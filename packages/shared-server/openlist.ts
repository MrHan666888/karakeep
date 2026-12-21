// JynTau-资源屋：OpenList 直链解析（REST 接口与 Web 下载路由共用的服务端逻辑）

const OPENLIST_LOGIN_TTL_MS = 10 * 60 * 1000;
const OPENLIST_TIMEOUT_MS = 15_000;

interface OpenListEnvelope<T> {
  code: number;
  message?: string;
  data?: T;
}

interface CachedToken {
  token: string;
  expiresAt: number;
}

// 进程内缓存 OpenList 登录 token，避免每次点击都重新登录
const globalForOpenList = globalThis as unknown as {
  __jyntauOpenListToken?: CachedToken;
};

interface OpenListConfig {
  baseUrl: string;
  publicUrl: string;
  username: string;
  password: string;
}

/** 读取 OpenList 连接配置（来自环境变量，仅服务端使用）。 */
function readOpenListConfig(): OpenListConfig {
  const baseUrl = process.env.JYNTAU_OPENLIST_BASE_URL;
  const username = process.env.JYNTAU_OPENLIST_USERNAME;
  const password = process.env.JYNTAU_OPENLIST_PASSWORD;
  if (!baseUrl || !username || !password) {
    throw new Error(
      "OpenList 未配置（JYNTAU_OPENLIST_BASE_URL/USERNAME/PASSWORD）",
    );
  }
  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    publicUrl: (process.env.JYNTAU_OPENLIST_PUBLIC_URL ?? baseUrl).replace(
      /\/+$/,
      "",
    ),
    username,
    password,
  };
}

/** 请求 OpenList JSON 接口。 */
async function openListRequest<T>(
  baseUrl: string,
  path: string,
  body: unknown,
  token?: string,
): Promise<OpenListEnvelope<T>> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: token } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(OPENLIST_TIMEOUT_MS),
  });
  return (await response.json()) as OpenListEnvelope<T>;
}

/** 获取 OpenList 管理员 token（带进程内缓存）。 */
async function getOpenListToken(
  baseUrl: string,
  username: string,
  password: string,
): Promise<string> {
  const cached = globalForOpenList.__jyntauOpenListToken;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.token;
  }
  const login = await openListRequest<{ token: string }>(
    baseUrl,
    "/api/auth/login",
    { username, password },
  );
  const token = login.data?.token;
  if (login.code !== 200 || !token) {
    throw new Error(`OpenList 登录失败：${login.message ?? login.code}`);
  }
  globalForOpenList.__jyntauOpenListToken = {
    token,
    expiresAt: Date.now() + OPENLIST_LOGIN_TTL_MS,
  };
  return token;
}

/** 通过 OpenList 文件详情接口换取带签名的文件直链；失败返回 null。 */
export async function resolveOpenListRawUrl(
  openlistPath: string,
): Promise<string | null> {
  const config = readOpenListConfig();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await getOpenListToken(
      config.baseUrl,
      config.username,
      config.password,
    );
    const detail = await openListRequest<{ raw_url?: string }>(
      config.baseUrl,
      "/api/fs/get",
      { path: openlistPath, password: "" },
      token,
    );
    if (detail.code === 200) {
      const rawUrl = detail.data?.raw_url;
      if (!rawUrl) {
        return null;
      }
      return rawUrl.startsWith("http")
        ? rawUrl
        : new URL(rawUrl, config.publicUrl).toString();
    }
    // token 可能失效，清缓存后重试一次
    globalForOpenList.__jyntauOpenListToken = undefined;
  }
  return null;
}
