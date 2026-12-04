// 商店截图用的演示数据：全部使用文档保留网段（RFC 5737 / RFC 3849），经真实引擎 evaluateCheck 计算，
// 不含任何真实出口或节点信息。
import { mergeTraceMeta, parseTrace } from "../../browser/src/lib/probes.js";
import { CLAUDE_TARGETS, evaluateCheck } from "../../browser/src/vendor/env-check.js";

const traceText = (ip, loc, colo) => `fl=1f1\nh=claude.ai\nip=${ip}\nts=1796400000.000\nvisit_scheme=https\ncolo=${colo}\nhttp=http/2\nloc=${loc}\ntls=TLSv1.3\nwarp=off\ngateway=off`;

const targets = (status = [200, 404, 200], rtt = [186, 241, 263]) =>
  CLAUDE_TARGETS.map((t, i) => ({ ...t, ok: true, rttMs: rtt[i], status: status[i], finalUrl: t.url, verdict: status[i] === 403 ? "suspect" : "reachable" }));

const local = (over = {}) => ({
  timezone: "America/Los_Angeles",
  timezoneOffset: 480,
  intlLocale: "en-US",
  languages: ["en-US", "en"],
  ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  brands: [],
  model: "",
  platform: "macOS",
  isMac: true,
  vendorFonts: [],
  commonCnFonts: ["PingFang SC"],
  ...over,
});

function build({ trace, meta, overseas, webrtc, dns, claude, localSignals }) {
  const claudeTrace = mergeTraceMeta(parseTrace(trace), meta);
  const result = evaluateCheck({ overseas, claudeTrace, webrtc, dns, claude, local: localSignals });
  return { trace: parseTrace(trace), claudeTrace, targets: claude, result, policy: null, at: Date.now() };
}

const overseasDns = { ok: true, source: "bash.ws", servers: [{ ip: "198.51.100.53", country: "US", countryName: "United States", asn: "", org: "Cloudflare" }] };
const mdnsWebrtc = { supported: true, blocked: false, publicIps: [], localIps: [], mdnsCount: 2, srflxCount: 0 };

export const SCENES = {
  // 干净：美区住宅宽带，时区语言一致
  clean: () =>
    build({
      trace: traceText("203.0.113.24", "US", "SJC"),
      meta: { country: "US", countryName: "United States", city: "San Jose", timezone: "America/Los_Angeles", asn: 7922, org: "Comcast Cable Communications", asnType: "isp", isDatacenter: false, isVpn: false, isProxy: false, isTor: false, isAbuser: false },
      overseas: { ok: true, ip: "203.0.113.24", country: "US", timezone: "America/Los_Angeles", asn: 7922, org: "Comcast Cable Communications", asnType: "isp", isDatacenter: false },
      webrtc: mdnsWebrtc,
      dns: overseasDns,
      claude: targets(),
      localSignals: local(),
    }),
  // 有隐患：骨干网出口、WebRTC 经香港节点、普通域名国内 DNS、本机时区语言为国内
  issues: () =>
    build({
      trace: traceText("198.51.100.77", "US", "LAX"),
      meta: { country: "US", countryName: "United States", city: "Los Angeles", timezone: "America/Los_Angeles", asn: 2914, org: "NTT America, Inc.", asnType: "isp", isDatacenter: false, isVpn: false, isProxy: false, isTor: false, isAbuser: false },
      overseas: { ok: true, ip: "203.0.113.90", country: "HK", timezone: "Asia/Hong_Kong", asn: 21859, org: "Zenlayer Inc" },
      webrtc: {
        supported: true,
        blocked: false,
        publicIps: ["2001:db8:1::5"],
        localIps: [],
        mdnsCount: 1,
        srflxCount: 1,
        publicMeta: { "2001:db8:1::5": { country: "HK", countryName: "Hong Kong", asn: 21859, org: "Zenlayer Inc", isDatacenter: true } },
      },
      dns: {
        ok: true,
        source: "bash.ws",
        servers: [
          { ip: "198.51.100.10", country: "CN", countryName: "China", asn: "", org: "Tencent" },
          { ip: "198.51.100.53", country: "US", countryName: "United States", asn: "", org: "Cloudflare" },
        ],
      },
      claude: targets([200, 404, 200], [228, 468, 512]),
      localSignals: local({ timezone: "Asia/Shanghai", timezoneOffset: -480, intlLocale: "zh-CN", languages: ["zh-CN", "zh", "en"] }),
    }),
  // 受限：分流漏了，Claude 走了香港节点
  blocked: () =>
    build({
      trace: traceText("203.0.113.140", "HK", "HKG"),
      meta: { country: "HK", countryName: "Hong Kong", city: "Hong Kong", timezone: "Asia/Hong_Kong", asn: 21859, org: "Zenlayer Inc", asnType: "hosting", isDatacenter: true, isVpn: false, isProxy: false, isTor: false, isAbuser: false },
      overseas: { ok: true, ip: "203.0.113.140", country: "HK", timezone: "Asia/Hong_Kong", asn: 21859, org: "Zenlayer Inc", isDatacenter: true },
      webrtc: mdnsWebrtc,
      dns: overseasDns,
      claude: targets([403, 403, 200], [62, 71, 88]).map((t) => (t.status === 403 ? { ...t, verdict: "suspect" } : t)),
      localSignals: local({ timezone: "Asia/Shanghai", timezoneOffset: -480, intlLocale: "zh-CN", languages: ["zh-CN", "en"] }),
    }),
};

export const IDLE_MONITOR = () => ({ country: "US", colo: "LAX", blocked: false, changedFrom: null, error: null, checkedAt: Date.now() - 6 * 60000 });
