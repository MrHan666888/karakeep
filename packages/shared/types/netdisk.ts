import { z } from "zod";

import { zBookmarkUrlSchema } from "./bookmarks";

// 网盘资源扩展类型（JynTau-资源屋二开）：存储类型 / 链接健康 / 同步请求与查询模型
export const zNetdiskStorageTypeSchema = z.enum([
  "baidu",
  "quark",
  "aliyun",
  "cloud115",
  "cloud123",
  "tianyi",
  "xunlei",
  "pikpak",
  "onedrive",
  "gdrive",
  "local",
  "other",
]);
export type ZNetdiskStorageType = z.infer<typeof zNetdiskStorageTypeSchema>;

// 存储类型枚举值到中文展示名的映射（同步脚本、接口返回说明共用）
export const NETDISK_STORAGE_LABELS: Record<ZNetdiskStorageType, string> = {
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

export const zNetdiskLinkStatusSchema = z.enum([
  "available",
  "broken",
  "replaced",
]);
export type ZNetdiskLinkStatus = z.infer<typeof zNetdiskLinkStatusSchema>;

export const zBookmarkNetdiskSchema = z.object({
  bookmarkId: z.string(),
  userId: z.string(),
  openlistPath: z.string(),
  storageType: z.string(),
  isFolder: z.boolean(),
  fileSize: z.number().int().nullable(),
  mimeType: z.string().nullable(),
  modifiedAt: z.date().nullable(),
  reason: z.string().nullable(),
  linkStatus: zNetdiskLinkStatusSchema,
  lastCheckedAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type ZBookmarkNetdisk = z.infer<typeof zBookmarkNetdiskSchema>;

// POST /v1/netdisk/upsert：OpenList 同步脚本/手动录入的统一入口
export const zNetdiskUpsertRequestSchema = z.object({
  openlistPath: z.string().min(1).max(2000),
  url: zBookmarkUrlSchema.max(2000),
  name: z.string().min(1).max(1000).optional(),
  storageType: zNetdiskStorageTypeSchema.optional().default("other"),
  isFolder: z.boolean().optional().default(false),
  fileSize: z.number().int().nonnegative().nullish(),
  mimeType: z.string().max(200).nullish(),
  modifiedAt: z.coerce.date().nullish(),
  reason: z.string().max(1000).nullish(),
  linkStatus: zNetdiskLinkStatusSchema.optional().default("available"),
  tags: z.array(z.string().min(1).max(64)).optional().default([]),
});
export type ZNetdiskUpsertRequest = z.infer<typeof zNetdiskUpsertRequestSchema>;

// PATCH /v1/netdisk/:bookmarkId：调整收录理由/链接状态等台账字段
export const zNetdiskUpdateRequestSchema = z.object({
  reason: z.string().max(1000).nullish(),
  linkStatus: zNetdiskLinkStatusSchema.optional(),
  storageType: zNetdiskStorageTypeSchema.optional(),
});
export type ZNetdiskUpdateRequest = z.infer<typeof zNetdiskUpdateRequestSchema>;

// GET /v1/netdisk/file：按书签 id 解析文件直链的查询参数
export const zNetdiskFileQuerySchema = z.object({
  id: z.string().min(1),
});

// GET /v1/netdisk：按网盘类型/链接状态/关键词查询台账
export const zNetdiskListQuerySchema = z.object({
  storageType: zNetdiskStorageTypeSchema.optional(),
  linkStatus: zNetdiskLinkStatusSchema.optional(),
  q: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});
export type ZNetdiskListQuery = z.infer<typeof zNetdiskListQuerySchema>;
