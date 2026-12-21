# OpenList → Karakeep 网盘资源同步

把 OpenList 里挂载的网盘文件同步成 Karakeep（JynTau-资源屋）里的资源书签 + 网盘台账字段。

## 前提

1. OpenList 正常运行（默认 `http://127.0.0.1:5244`），并已在其中挂载网盘。
2. Karakeep（JynTau-资源屋）运行在自建镜像版本（含 `/api/v1/netdisk/*` 扩展接口）。
3. 在 Karakeep 网页「设置 → API Keys」创建一个 API Key（full access）。

## 配置

在 `/opt/karakeep/openlist_sync.env`（权限 600）写入：

```
OPENLIST_BASE_URL=http://127.0.0.1:5244
OPENLIST_USERNAME=你的OpenList管理员账号
OPENLIST_PASSWORD=你的OpenList管理员密码
KARAKEEP_BASE_URL=http://127.0.0.1:5250
KARAKEEP_API_TOKEN=你的Karakeep API Key
# 可选：书签里打开 OpenList 的地址，默认同 OPENLIST_BASE_URL
# OPENLIST_PUBLIC_URL=http://192.168.22.12:5244
```

## 使用

```bash
# 查看 OpenList 根目录挂载（帮助确定 --root）
python3 sync_openlist.py --list

# 预览将要写入的内容（不写库）
python3 sync_openlist.py --root "/夸克网盘/学习资料" --depth 2 --dry-run

# 正式同步（重复执行是幂等的：同一路径更新已有条目）
python3 sync_openlist.py --root "/夸克网盘/学习资料" --depth 2

# 多个目录 / 包含文件夹 / 安全上限
python3 sync_openlist.py --root "/阿里云盘/电子书" --root "/夸克网盘/课程" --depth 1 --include-folders --max-items 800
```

## 同步后的效果

- 每个网盘文件在 Karakeep 中生成一条书签：
  - 标题 = 文件名，外链 = OpenList 的 Web 路径地址
  - 备注自动写入：网盘类型 / OpenList 路径 / 文件大小 / 收录理由
  - 标签自动附加：`网盘:<名称>`、路径前两段、文件类型（如 `视频`）——只增不删，不会覆盖你手动加的标签
- 台账字段存于 `bookmarkNetdisk` 表，可通过扩展接口访问：
  - `GET /api/v1/netdisk?storageType=&linkStatus=&q=&limit=&offset=`
  - `POST /api/v1/netdisk/upsert`（同步脚本使用）
  - `PATCH /api/v1/netdisk/:bookmarkId`（改收录理由 / 链接状态 `available|broken|replaced`）
