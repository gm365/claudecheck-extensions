// 零依赖 HTTPS GET：直连，或按 Claude Code 的方式经 HTTP(S) 代理 CONNECT 隧道。
// 不跟随跳转（要拿到地区封锁的 Location），响应体最多读 64 KB。
import http from "node:http";
import https from "node:https";
import tls from "node:tls";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ClaudeCheck-VSCode";
const MAX_BODY = 64 * 1024;

function openTunnel(proxy, host, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const mod = proxy.scheme === "https" ? https : http;
    const headers = { host: `${host}:${port}` };
    if (proxy.auth) headers["proxy-authorization"] = `Basic ${Buffer.from(proxy.auth).toString("base64")}`;
    const req = mod.request({ host: proxy.host, port: proxy.port, method: "CONNECT", path: `${host}:${port}`, headers, timeout: timeoutMs });
    req.once("connect", (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        reject(Object.assign(new Error(`proxy CONNECT ${res.statusCode}`), { code: "PROXY_CONNECT" }));
      } else resolve(socket);
    });
    req.once("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    req.once("error", reject);
    req.end();
  });
}

/**
 * @param {string} url
 * @param {{ proxy?: ReturnType<import("./proxy.js").resolveProxy>, timeoutMs?: number }} opts
 * @returns {Promise<{ ok: true, status: number, location: string, body: string, ms: number } | { ok: false, error: "timeout" | "network" | "proxy", detail: string, ms: number }>}
 */
export async function httpsGet(url, { proxy = null, timeoutMs = 6000 } = {}) {
  const u = new URL(url);
  const port = Number(u.port || 443);
  const start = performance.now();
  const ms = () => Math.max(1, Math.round(performance.now() - start));
  let timer;
  try {
    const socket = proxy?.mode === "proxy" ? await openTunnel(proxy, u.hostname, port, timeoutMs) : null;
    const res = await new Promise((resolve, reject) => {
      const req = https.request({
        host: u.hostname,
        port,
        path: `${u.pathname}${u.search}`,
        method: "GET",
        servername: u.hostname,
        headers: { "user-agent": UA, accept: "*/*" },
        agent: false,
        ...(socket ? { createConnection: () => tls.connect({ socket, servername: u.hostname }) } : {}),
      });
      timer = setTimeout(() => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })), timeoutMs);
      req.once("response", (r) => {
        let body = "";
        r.setEncoding("utf8");
        r.on("data", (c) => {
          if (body.length < MAX_BODY) body += c;
        });
        r.once("end", () => resolve({ status: r.statusCode || 0, location: String(r.headers.location || ""), body }));
        r.once("error", reject);
      });
      req.once("error", reject);
      req.end();
    });
    return { ok: true, ...res, ms: ms() };
  } catch (err) {
    const error = err?.code === "ETIMEDOUT" ? "timeout" : err?.code === "PROXY_CONNECT" || (proxy?.mode === "proxy" && err?.code === "ECONNREFUSED") ? "proxy" : "network";
    return { ok: false, error, detail: String(err?.message || err), ms: ms() };
  } finally {
    clearTimeout(timer);
  }
}
