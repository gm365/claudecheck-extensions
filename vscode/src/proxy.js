// 按 Claude Code 的规则还原它实际使用的代理（纯函数，便于单测）：
// - 依次取 https_proxy、HTTPS_PROXY、http_proxy、HTTP_PROXY 中第一个有值的
// - settings.json 的 env 覆盖 shell 环境；优先级：项目本地 > 项目 > 用户
// - 不支持 SOCKS；ALL_PROXY 不读取（只设了 ALL_PROXY 时会直连）
// 参考 https://code.claude.com/docs/en/network-config

export const PROXY_KEYS = ["https_proxy", "HTTPS_PROXY", "http_proxy", "HTTP_PROXY"];
const NO_PROXY_KEYS = ["no_proxy", "NO_PROXY"];
const ALL_PROXY_KEYS = ["all_proxy", "ALL_PROXY"];
/** 只读取这些键：settings.json 里可能有 API Key / Token，绝不读取、展示或传输它们的值 */
export const ENV_WHITELIST = [...PROXY_KEYS, ...NO_PROXY_KEYS, ...ALL_PROXY_KEYS, "ANTHROPIC_BASE_URL", "TZ", "LANG", "LC_ALL"];

export const OFFICIAL_API_HOST = "api.anthropic.com";

function pick(obj = {}) {
  const out = {};
  for (const k of ENV_WHITELIST) {
    if (typeof obj[k] === "string" && obj[k].trim()) out[k] = obj[k].trim();
  }
  return out;
}

/**
 * 合并 shell 环境与 settings.json 各层 env。layers 由低到高：[{ name, env }]。
 * 返回合并后的白名单环境，以及每个键来自哪一层（用于提示「代理写在哪里」）。
 */
export function mergeClaudeEnv(processEnv, layers = []) {
  const env = pick(processEnv);
  const source = Object.fromEntries(Object.keys(env).map((k) => [k, "shell"]));
  for (const layer of layers) {
    for (const [k, v] of Object.entries(pick(layer?.env))) {
      env[k] = v;
      source[k] = layer.name;
    }
  }
  return { env, source };
}

export function noProxyMatches(noProxy, host) {
  const h = String(host || "").toLowerCase();
  return String(noProxy || "")
    .split(/[\s,]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule === "*") return true;
      const bare = rule.replace(/^\*?\./, "").replace(/:\d+$/, "");
      return h === bare || h.endsWith(`.${bare}`);
    });
}

/** 解析 Claude Code 访问 host 时实际使用的代理 */
export function resolveProxy(env = {}, host = OFFICIAL_API_HOST) {
  const key = PROXY_KEYS.find((k) => env[k]);
  const raw = key ? env[key] : "";
  const noProxy = NO_PROXY_KEYS.map((k) => env[k]).find(Boolean) || "";
  const allProxy = ALL_PROXY_KEYS.map((k) => env[k]).find(Boolean) || "";
  let url = null;
  let scheme = "";
  if (raw) {
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
      scheme = url.protocol.replace(/:$/, "").toLowerCase();
    } catch {
      scheme = "invalid";
    }
  }
  const bypassed = Boolean(raw) && noProxyMatches(noProxy, host);
  const supported = !raw || scheme === "http" || scheme === "https";
  return {
    key: key || "",
    raw,
    // 只给出主机与端口，去掉可能内嵌的账号密码
    display: url ? `${scheme}://${url.hostname}${url.port ? `:${url.port}` : ""}` : raw ? "无法解析" : "",
    scheme,
    host: url?.hostname || "",
    port: url ? Number(url.port || (scheme === "https" ? 443 : 80)) : 0,
    auth: url && url.username ? `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password || "")}` : "",
    supported,
    noProxy,
    bypassed,
    allProxy,
    allProxyIgnored: !raw && Boolean(allProxy),
    // 最终路径：proxy = 经 HTTP(S) 代理；direct = 直连（含 TUN 接管的情况）
    mode: raw && supported && !bypassed ? "proxy" : "direct",
  };
}

export function baseUrlInfo(env = {}) {
  const raw = env.ANTHROPIC_BASE_URL || "";
  if (!raw) return { set: false, official: true, host: OFFICIAL_API_HOST };
  let host = "";
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    host = raw;
  }
  return { set: true, official: host === OFFICIAL_API_HOST, host };
}
