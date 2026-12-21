import type { Metadata } from "next";
import type { SQL } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { Download, ExternalLink, HardDrive, Search } from "lucide-react";

import { db } from "@karakeep/db";
import { bookmarkLinks, bookmarkNetdisk, bookmarks } from "@karakeep/db/schema";
import { getServerAuthSession } from "@/server/auth";

export const metadata: Metadata = {
  title: "资源站 | JynTau-资源屋",
  description: "我的网盘资源，一键直达下载",
};

export const dynamic = "force-dynamic";

const STORAGE_LABELS: Record<string, string> = {
  baidu: "百度网盘",
  quark: "夸克网盘",
  aliyun: "阿里云盘",
  cloud115: "115网盘",
  cloud123: "123云盘",
  tianyi: "天翼云盘",
  xunlei: "迅雷网盘",
  pikpak: "PikPak",
  onedrive: "OneDrive",
  gdrive: "Google Drive",
  local: "本地存储",
  other: "其他网盘",
};

const FILE_ICONS: [RegExp, string][] = [
  [/\.(mp4|mkv|flv|avi|mov|wmv|ts|rmvb|m4v)$/i, "🎬"],
  [/\.(mp3|flac|wav|aac|m4a|ogg)$/i, "🎵"],
  [/\.(jpg|jpeg|png|gif|webp|bmp|svg)$/i, "🖼️"],
  [/\.(pdf|doc|docx|ppt|pptx|xls|xlsx|txt|md)$/i, "📄"],
  [/\.(epub|mobi|azw3)$/i, "📚"],
  [/\.(zip|rar|7z|tar|gz)$/i, "🗜️"],
  [/\.(apk|exe|msi|dmg)$/i, "📦"],
];

/** 按文件扩展名返回图标 emoji。 */
function iconFor(name: string): string {
  for (const [pattern, icon] of FILE_ICONS) {
    if (pattern.test(name)) {
      return icon;
    }
  }
  return "📁";
}

/** 把字节数格式化为易读容量。 */
function formatSize(bytes: number | null): string {
  if (!bytes) {
    return "—";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 100 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}

/** 生成带筛选条件的页面链接。 */
function buildHref(filters: {
  q?: string;
  storage?: string;
  status?: string;
}): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.storage) params.set("storage", filters.storage);
  if (filters.status) params.set("status", filters.status);
  const query = params.toString();
  return `/dashboard/resources${query ? `?${query}` : ""}`;
}

/** 筛选 chip 的样式。 */
function chipClass(active: boolean): string {
  return `inline-flex h-8 items-center rounded-full border px-3 text-xs transition ${
    active
      ? "border-primary bg-primary text-primary-foreground"
      : "bg-background text-muted-foreground hover:text-foreground"
  }`;
}

interface ResourcesPageProps {
  searchParams: Promise<{ q?: string; storage?: string; status?: string }>;
}

export default async function ResourcesPage({
  searchParams,
}: ResourcesPageProps) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) {
    redirect("/signin");
  }
  const params = await searchParams;
  const keyword = (params.q ?? "").trim();
  const storage = (params.storage ?? "").trim();
  const status = (params.status ?? "").trim();

  const filters: SQL[] = [eq(bookmarkNetdisk.userId, session.user.id)];
  if (storage) {
    filters.push(eq(bookmarkNetdisk.storageType, storage));
  }
  if (status) {
    filters.push(sql`${bookmarkNetdisk.linkStatus} = ${status}`);
  }
  if (keyword) {
    const keywordClause = or(
      sql`INSTR(${bookmarkNetdisk.openlistPath}, ${keyword}) > 0`,
      sql`INSTR(${bookmarks.title}, ${keyword}) > 0`,
    );
    if (keywordClause) {
      filters.push(keywordClause);
    }
  }

  const rows = await db
    .select({
      bookmarkId: bookmarkNetdisk.bookmarkId,
      title: bookmarks.title,
      url: bookmarkLinks.url,
      storageType: bookmarkNetdisk.storageType,
      isFolder: bookmarkNetdisk.isFolder,
      fileSize: bookmarkNetdisk.fileSize,
      openlistPath: bookmarkNetdisk.openlistPath,
      linkStatus: bookmarkNetdisk.linkStatus,
      reason: bookmarkNetdisk.reason,
    })
    .from(bookmarkNetdisk)
    .innerJoin(bookmarks, eq(bookmarks.id, bookmarkNetdisk.bookmarkId))
    .leftJoin(bookmarkLinks, eq(bookmarkLinks.id, bookmarks.id))
    .where(and(...filters))
    .orderBy(desc(bookmarkNetdisk.updatedAt))
    .limit(300);

  const storageTypes = Array.from(new Set(rows.map((row) => row.storageType)));
  const totalBytes = rows.reduce((sum, row) => sum + (row.fileSize ?? 0), 0);
  const hasFilter = Boolean(keyword || storage || status);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-5 sm:px-6">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
            JynTau Resource Hub
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight">
            <HardDrive className="size-6" /> 资源站
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            我的网盘资源，点开即可直接下载 · 共 {rows.length} 个资源 ·{" "}
            {formatSize(totalBytes)}
          </p>
        </div>
        <form
          action="/dashboard/resources"
          method="get"
          className="flex w-full gap-2 sm:w-80"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              name="q"
              defaultValue={keyword}
              placeholder="搜索资源名称或路径…"
              className="h-10 w-full rounded-xl border bg-background pl-9 pr-3 text-sm outline-none focus:border-primary"
            />
          </div>
          <button
            type="submit"
            className="h-10 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            搜索
          </button>
        </form>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={buildHref({ q: keyword, status })}
          className={chipClass(!storage)}
        >
          全部网盘
        </Link>
        {storageTypes.map((type) => (
          <Link
            key={type}
            href={buildHref({ q: keyword, storage: type, status })}
            className={chipClass(storage === type)}
          >
            {STORAGE_LABELS[type] ?? type}
          </Link>
        ))}
        <span className="mx-1 h-4 w-px bg-border" />
        <Link
          href={buildHref({
            q: keyword,
            storage,
            status: status === "available" ? "" : "available",
          })}
          className={chipClass(status === "available")}
        >
          仅看可用
        </Link>
        {hasFilter && (
          <Link
            href="/dashboard/resources"
            className="ml-auto text-xs text-muted-foreground underline-offset-4 hover:underline"
          >
            清除筛选
          </Link>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed py-16 text-center">
          <span className="text-4xl">📦</span>
          <h2 className="mt-3 text-base font-semibold">
            {hasFilter ? "没有匹配的资源" : "资源站还是空的"}
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            {hasFilter
              ? "换个关键词或清除筛选条件试试。"
              : "在服务器上执行 OpenList 同步脚本后，你的网盘文件会出现在这里，点开即可下载。"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => {
            const title =
              row.title ?? row.openlistPath.split("/").pop() ?? "未命名资源";
            const parts = title.split(".");
            const ext =
              parts.length > 1 ? parts[parts.length - 1].toUpperCase() : "FILE";
            const dirPath = row.openlistPath
              .split("/")
              .slice(1, -1)
              .join(" / ");
            const downloadHref = `/api/jyntau/file?id=${encodeURIComponent(row.bookmarkId)}`;
            return (
              <article
                key={row.bookmarkId}
                className="flex flex-col gap-3 rounded-2xl border bg-card p-4 transition hover:border-primary/50 hover:shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-2xl">
                    {row.isFolder ? "📁" : iconFor(title)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2
                      className="line-clamp-2 break-words text-sm font-semibold leading-snug"
                      title={title}
                    >
                      {title}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-foreground/80">
                        {STORAGE_LABELS[row.storageType] ?? row.storageType}
                      </span>
                      {!row.isFolder && <span>{formatSize(row.fileSize)}</span>}
                      <span>{row.isFolder ? "文件夹" : ext}</span>
                      {row.linkStatus !== "available" && (
                        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">
                          已失效
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                {dirPath && (
                  <p
                    className="truncate text-xs text-muted-foreground"
                    title={row.openlistPath}
                  >
                    目录：{dirPath}
                  </p>
                )}
                {row.reason && (
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    收录理由：{row.reason}
                  </p>
                )}
                <div className="mt-auto flex items-center gap-2 pt-1">
                  <a
                    href={downloadHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
                  >
                    <Download className="size-4" />
                    {row.isFolder ? "打开文件夹" : "下载"}
                  </a>
                  {row.url && (
                    <a
                      href={row.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs text-muted-foreground transition hover:text-foreground"
                      title="在 OpenList 中打开"
                    >
                      <ExternalLink className="size-3.5" /> 网盘页
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
