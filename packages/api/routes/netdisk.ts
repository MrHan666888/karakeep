import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { Hono } from "hono";

import { bookmarkLinks, bookmarkNetdisk, bookmarks } from "@karakeep/db/schema";
import { resolveOpenListRawUrl } from "@karakeep/shared-server/openlist";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";
import {
  NETDISK_STORAGE_LABELS,
  zNetdiskFileQuerySchema,
  zNetdiskListQuerySchema,
  zNetdiskUpdateRequestSchema,
  zNetdiskUpsertRequestSchema,
} from "@karakeep/shared/types/netdisk";

import { authMiddleware } from "../middlewares/auth";
import { rejectMutationInReadOnlyMode } from "../middlewares/readOnlyMode";

const SIZE_UNITS = ["KB", "MB", "GB", "TB"] as const;

/** 把字节数格式化为易读的容量文本（用于书签备注展示）。 */
function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) {
    return "未知";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < SIZE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${SIZE_UNITS[unitIndex]}`;
}

/** 组装网盘书签的备注文本（在 Karakeep 原生详情页即可看到核心台账信息）。 */
function buildNetdiskNote(input: {
  storageType: string;
  openlistPath: string;
  isFolder: boolean;
  fileSize?: number | null;
  reason?: string | null;
}): string {
  const storageLabel =
    NETDISK_STORAGE_LABELS[
      input.storageType as keyof typeof NETDISK_STORAGE_LABELS
    ] ?? input.storageType;
  const lines = [
    "【网盘资源】",
    `网盘：${storageLabel}`,
    `路径：${input.openlistPath}`,
    `大小：${input.isFolder ? "文件夹" : formatFileSize(input.fileSize)}`,
  ];
  if (input.reason) {
    lines.push(`收录理由：${input.reason}`);
  }
  return lines.join("\n");
}

const app = new Hono()
  .use(authMiddleware)

  // GET /v1/netdisk：查询当前用户的网盘资源台账
  .get("/", zValidator("query", zNetdiskListQuerySchema), async (c) => {
    const query = c.req.valid("query");
    const userId = c.var.ctx.user.id;
    const conditions = [eq(bookmarkNetdisk.userId, userId)];
    if (query.storageType) {
      conditions.push(eq(bookmarkNetdisk.storageType, query.storageType));
    }
    if (query.linkStatus) {
      conditions.push(eq(bookmarkNetdisk.linkStatus, query.linkStatus));
    }
    if (query.q) {
      // 用 INSTR 做精确子串匹配，避免 LIKE 把下划线/百分号当通配符
      const keywordCondition = or(
        sql`INSTR(${bookmarkNetdisk.openlistPath}, ${query.q}) > 0`,
        sql`INSTR(${bookmarks.title}, ${query.q}) > 0`,
      );
      if (keywordCondition) {
        conditions.push(keywordCondition);
      }
    }
    const items = await c.var.ctx.db
      .select({
        netdisk: bookmarkNetdisk,
        title: bookmarks.title,
        url: bookmarkLinks.url,
        archived: bookmarks.archived,
        favourited: bookmarks.favourited,
        note: bookmarks.note,
      })
      .from(bookmarkNetdisk)
      .innerJoin(bookmarks, eq(bookmarks.id, bookmarkNetdisk.bookmarkId))
      .leftJoin(bookmarkLinks, eq(bookmarkLinks.id, bookmarks.id))
      .where(and(...conditions))
      .orderBy(desc(bookmarkNetdisk.updatedAt))
      .limit(query.limit)
      .offset(query.offset);
    return c.json({ items }, 200);
  })

  // GET /v1/netdisk/file?id=...：解析网盘资源的带签名直链并 302 跳转
  .get("/file", zValidator("query", zNetdiskFileQuerySchema), async (c) => {
    const { id } = c.req.valid("query");
    const userId = c.var.ctx.user.id;
    const meta = await c.var.ctx.db.query.bookmarkNetdisk.findFirst({
      where: and(
        eq(bookmarkNetdisk.bookmarkId, id),
        eq(bookmarkNetdisk.userId, userId),
      ),
    });
    if (!meta) {
      return c.json({ error: "Netdisk resource not found" }, 404);
    }
    if (meta.isFolder) {
      const link = await c.var.ctx.db.query.bookmarkLinks.findFirst({
        where: eq(bookmarkLinks.id, id),
      });
      if (!link?.url) {
        return c.json({ error: "Folder has no link" }, 404);
      }
      return c.redirect(link.url, 302);
    }
    const rawUrl = await resolveOpenListRawUrl(meta.openlistPath);
    if (!rawUrl) {
      return c.json({ error: "Failed to resolve download url" }, 502);
    }
    return c.redirect(rawUrl, 302);
  })

  // POST /v1/netdisk/upsert：OpenList 同步/手动录入的幂等写入入口
  .post(
    "/upsert",
    rejectMutationInReadOnlyMode,
    zValidator("json", zNetdiskUpsertRequestSchema),
    async (c) => {
      const input = c.req.valid("json");
      const userId = c.var.ctx.user.id;
      const db = c.var.ctx.db;
      const existing = await db.query.bookmarkNetdisk.findFirst({
        where: and(
          eq(bookmarkNetdisk.userId, userId),
          eq(bookmarkNetdisk.openlistPath, input.openlistPath),
        ),
      });
      const metaValues = {
        storageType: input.storageType,
        isFolder: input.isFolder,
        fileSize: input.fileSize ?? null,
        mimeType: input.mimeType ?? null,
        modifiedAt: input.modifiedAt ?? null,
        reason: input.reason ?? null,
        linkStatus: input.linkStatus,
      };
      let bookmarkId: string;
      let created = false;
      if (existing) {
        bookmarkId = existing.bookmarkId;
        await db
          .update(bookmarkNetdisk)
          .set(metaValues)
          .where(eq(bookmarkNetdisk.bookmarkId, bookmarkId));
        if (input.name) {
          await c.var.api.bookmarks.updateBookmark({
            bookmarkId,
            title: input.name,
          });
        }
      } else {
        const bookmark = await c.var.api.bookmarks.createBookmark({
          type: BookmarkTypes.LINK,
          url: input.url,
          title: input.name,
          note: buildNetdiskNote(input),
          crawlPriority: "low",
          source: "api",
        });
        bookmarkId = bookmark.id;
        created = !bookmark.alreadyExists;
        await db.insert(bookmarkNetdisk).values({
          bookmarkId,
          userId,
          openlistPath: input.openlistPath,
          ...metaValues,
        });
      }
      const tags = Array.from(
        new Set(input.tags.map((tag) => tag.trim()).filter(Boolean)),
      );
      if (tags.length > 0) {
        await c.var.api.bookmarks.updateTags({
          bookmarkId,
          attach: tags.map((tagName) => ({ tagName })),
          detach: [],
        });
      }
      return c.json({ bookmarkId, created }, created ? 201 : 200);
    },
  )

  // PATCH /v1/netdisk/:bookmarkId：更新收录理由、链接健康状态等字段
  .patch(
    "/:bookmarkId",
    rejectMutationInReadOnlyMode,
    zValidator("json", zNetdiskUpdateRequestSchema),
    async (c) => {
      const bookmarkId = c.req.param("bookmarkId");
      const body = c.req.valid("json");
      const userId = c.var.ctx.user.id;
      const db = c.var.ctx.db;
      const existing = await db.query.bookmarkNetdisk.findFirst({
        where: and(
          eq(bookmarkNetdisk.bookmarkId, bookmarkId),
          eq(bookmarkNetdisk.userId, userId),
        ),
      });
      if (!existing) {
        return c.json({ error: "Netdisk resource not found" }, 404);
      }
      await db
        .update(bookmarkNetdisk)
        .set({
          ...(body.reason !== undefined ? { reason: body.reason } : {}),
          ...(body.linkStatus !== undefined
            ? { linkStatus: body.linkStatus, lastCheckedAt: new Date() }
            : {}),
          ...(body.storageType !== undefined
            ? { storageType: body.storageType }
            : {}),
        })
        .where(eq(bookmarkNetdisk.bookmarkId, bookmarkId));
      const updated = await db.query.bookmarkNetdisk.findFirst({
        where: eq(bookmarkNetdisk.bookmarkId, bookmarkId),
      });
      return c.json({ netdisk: updated }, 200);
    },
  );

export default app;
