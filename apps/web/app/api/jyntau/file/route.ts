import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";

import { db } from "@karakeep/db";
import { bookmarkLinks, bookmarkNetdisk } from "@karakeep/db/schema";
import { resolveOpenListRawUrl } from "@karakeep/shared-server/openlist";

import { getServerAuthSession } from "@/server/auth";

export const dynamic = "force-dynamic";

/** 资源站下载入口：校验登录态后把网盘文件解析为带签名的直链并 302 跳转。 */
export async function GET(request: NextRequest) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const bookmarkId = request.nextUrl.searchParams.get("id");
  if (!bookmarkId) {
    return NextResponse.json({ error: "缺少 id 参数" }, { status: 400 });
  }
  const meta = await db.query.bookmarkNetdisk.findFirst({
    where: and(
      eq(bookmarkNetdisk.bookmarkId, bookmarkId),
      eq(bookmarkNetdisk.userId, session.user.id),
    ),
  });
  if (!meta) {
    return NextResponse.json({ error: "资源不存在" }, { status: 404 });
  }
  if (meta.isFolder) {
    const link = await db.query.bookmarkLinks.findFirst({
      where: eq(bookmarkLinks.id, bookmarkId),
    });
    if (!link?.url) {
      return NextResponse.json(
        { error: "文件夹缺少网盘地址" },
        { status: 404 },
      );
    }
    return NextResponse.redirect(link.url);
  }
  try {
    const rawUrl = await resolveOpenListRawUrl(meta.openlistPath);
    if (!rawUrl) {
      return NextResponse.json(
        { error: "未能获取到下载直链" },
        { status: 502 },
      );
    }
    return NextResponse.redirect(rawUrl);
  } catch (error) {
    return NextResponse.json(
      { error: `获取下载链接失败：${(error as Error).message}` },
      { status: 502 },
    );
  }
}
