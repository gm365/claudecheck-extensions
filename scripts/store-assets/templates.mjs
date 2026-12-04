// 商店展示图模板（HTML → 截图）。尺寸：截图 1280×800（Chrome / Firefox / Edge 通用），
// 小宣传图 440×280，横幅 1400×560。品牌保持中立，只出现 ClaudeCheck。

const FONT = `-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
const MONO = `"SF Mono", ui-monospace, Menlo, monospace`;

const THEMES = {
  dark: { bg: "#0b0e10", ink: "#edf2f1", ink2: "#aab6b6", mute: "#74817f", line: "rgb(255 255 255 / 0.08)", card: "#12171a", accent: "#46d2b3", glow: "rgb(70 210 179 / 0.16)", toolbar: "#1b2226" },
  light: { bg: "#f2f5f5", ink: "#0f1b1b", ink2: "#435251", mute: "#6c7c7b", line: "rgb(16 36 34 / 0.1)", card: "#ffffff", accent: "#0f6b5c", glow: "rgb(15 107 92 / 0.12)", toolbar: "#e6ecec" },
};

function shell({ w, h, theme, body }) {
  const t = THEMES[theme];
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:${w}px;height:${h}px;overflow:hidden}
  body{font-family:${FONT};color:${t.ink};-webkit-font-smoothing:antialiased;
    background:
      radial-gradient(900px 600px at 82% 18%, ${t.glow}, transparent 60%),
      radial-gradient(700px 500px at 0% 100%, ${t.glow}, transparent 65%),
      ${t.bg};}
  body::before{content:"";position:fixed;inset:0;background-image:radial-gradient(${t.line} 1px,transparent 1px);background-size:22px 22px;
    -webkit-mask-image:linear-gradient(115deg,transparent 30%,#000 75%);opacity:.9}
  .eyebrow{display:inline-flex;align-items:center;gap:10px;color:${t.accent};font:600 15px/1 ${FONT};letter-spacing:.14em}
  .eyebrow img{width:26px;height:26px;border-radius:7px}
  h1{font-size:50px;line-height:1.16;font-weight:650;letter-spacing:-.01em}
  h1 em{font-style:normal;color:${t.accent}}
  .sub{color:${t.ink2};font-size:19px;line-height:1.7}
  .points{display:grid;gap:14px}
  .points li{list-style:none;display:grid;grid-template-columns:22px 1fr;gap:12px;font-size:17px;line-height:1.55;color:${t.ink}}
  .points li::before{content:"";width:8px;height:8px;margin:9px 0 0 6px;border-radius:50%;background:${t.accent};box-shadow:0 0 0 5px ${t.glow}}
  .points small{display:block;color:${t.mute};font-size:14px}
  .foot{position:absolute;left:72px;bottom:34px;color:${t.mute};font-size:13px;letter-spacing:.02em}
  .win{position:absolute;border-radius:16px;overflow:hidden;background:${t.card};
    box-shadow:0 0 0 1px ${t.line},0 40px 90px -30px rgb(0 0 0 / ${theme === "dark" ? 0.85 : 0.28}),0 18px 40px -20px rgb(0 0 0 / ${theme === "dark" ? 0.6 : 0.18})}
  .bar{height:46px;display:flex;align-items:center;gap:10px;padding:0 16px;background:${t.toolbar};border-bottom:1px solid ${t.line}}
  .dots{display:flex;gap:7px}.dots i{width:11px;height:11px;border-radius:50%;background:${t.line}}
  .url{flex:1;height:28px;border-radius:999px;background:${t.card};border:1px solid ${t.line};display:flex;align-items:center;padding:0 14px;color:${t.mute};font:500 13px/1 ${MONO}}
  .ext{position:relative;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:${t.glow}}
  .ext img{width:18px;height:18px;border-radius:4px}
  .badge{position:absolute;right:-8px;bottom:-5px;padding:1px 4px;border-radius:4px;font:700 10px/12px ${MONO};color:#fff}
  .pop{display:block;overflow:hidden;position:relative}
  .pop img{display:block;width:100%}
  .pop.fade::after{content:"";position:absolute;left:0;right:0;bottom:0;height:90px;background:linear-gradient(transparent,${t.card})}
  table{border-collapse:collapse;width:100%;font-size:16px}
  th,td{padding:13px 10px;border-bottom:1px solid ${t.line};text-align:left}
  th{color:${t.mute};font-weight:500;font-size:13px;letter-spacing:.06em}
  td.y{color:${t.accent};font-weight:650;text-align:center}
  td.n{color:${t.mute};text-align:center}
  th.c{text-align:center}
  .chips{display:flex;flex-wrap:wrap;gap:10px}
  .chips span{padding:7px 14px;border-radius:999px;border:1px solid ${t.line};background:${t.card};color:${t.ink2};font-size:14px}
  </style></head><body>${body}</body></html>`;
}

/** 浏览器窗口 + 插件弹窗：popup 为 2x 截图，按 scale 缩放显示，cropH 控制可见高度（CSS 像素） */
function browser({ img, icon, left, top, width, popupScale = 1.12, cropTop = 0, cropH = 600, url = "claude.ai", badge, theme = "dark" }) {
  const popW = Math.round(392 * popupScale);
  const t = THEMES[theme];
  return `<div class="win" style="left:${left}px;top:${top}px;width:${width}px">
    <div class="bar"><span class="dots"><i></i><i></i><i></i></span><span class="url">${url}</span>
      <span class="ext"><img src="${icon}">${badge ? `<b class="badge" style="background:${badge.color}">${badge.text}</b>` : ""}</span></div>
    <div style="display:flex;justify-content:flex-end;padding:0 10px 0 0;background:${t.card}">
      <div class="pop fade" style="width:${popW}px;height:${cropH}px">
        <img src="${img}" style="margin-top:-${Math.round(cropTop * popupScale)}px">
      </div>
    </div>
  </div>`;
}

const left = (inner) => `<div style="position:absolute;left:72px;top:0;bottom:0;width:560px;display:flex;flex-direction:column;justify-content:center;gap:26px">${inner}</div>`;
const eyebrow = (icon, text = "ClaudeCheck") => `<span class="eyebrow"><img src="${icon}">${text}</span>`;
const DISCLAIMER = "ClaudeCheck 为独立开源工具，与 Anthropic 无关联。";

export const PAGES = [
  {
    name: "screenshot-1-real-exit",
    w: 1280,
    h: 800,
    video: true,
    html: ({ img, icon }) =>
      shell({
        w: 1280, h: 800, theme: "dark",
        body:
          left(`${eyebrow(icon)}
            <h1>直接读取<br><em>Claude 真实出口</em></h1>
            <p class="sub">插件请求与你访问 claude.ai 走同一条代理路由。测到的就是 Claude 实际使用的节点，不靠分流规则，也不用手动粘贴 trace。</p>
            <ul class="points"><li><div>出口国家、节点机房与 IP 类型<small>识别受限地区、云机房、骨干网与住宅宽带</small></div></li>
            <li><div>两项独立风险分，0–100 越低越安全<small>网络与代理 · 本地指纹</small></div></li></ul>`) +
          browser({ img: img.issuesDark, icon, left: 690, top: 70, width: 540, cropH: 640 }) +
          `<p class="foot">${DISCLAIMER}</p>`,
      }),
  },
  {
    name: "screenshot-2-vs-web",
    w: 1280,
    h: 800,
    video: true,
    html: ({ img, icon }) =>
      shell({
        w: 1280, h: 800, theme: "light",
        body:
          left(`${eyebrow(icon)}
            <h1>网页测不到的，<br><em>插件能测</em></h1>
            <table><thead><tr><th>检测能力</th><th class="c">网页版</th><th class="c">插件</th></tr></thead><tbody>
            <tr><td>读取 claude.ai 真实出口</td><td class="n">靠分流规则猜</td><td class="y">直接读取</td></tr>
            <tr><td>Anthropic 域名真实状态码</td><td class="n">只知通不通</td><td class="y">200 / 403 / 延迟</td></tr>
            <tr><td>节点切换后台提醒</td><td class="n">—</td><td class="y">工具栏角标</td></tr>
            <tr><td>WebRTC 一键修复</td><td class="n">—</td><td class="y">可随时恢复</td></tr>
            <tr><td>本地指纹（时区、语言、字体）</td><td class="y">✓</td><td class="y">✓</td></tr>
            </tbody></table>`) +
          browser({ img: img.cleanLight, icon, left: 690, top: 70, width: 540, cropH: 640, theme: "light" }) +
          `<p class="foot">${DISCLAIMER}</p>`,
      }),
  },
  {
    name: "screenshot-3-monitor",
    w: 1280,
    h: 800,
    video: true,
    html: ({ img, icon }) =>
      shell({
        w: 1280, h: 800, theme: "dark",
        body:
          left(`${eyebrow(icon)}
            <h1>节点掉到受限地区，<br><em>角标立刻提醒</em></h1>
            <p class="sub">后台定时读取 claude.ai 出口（可关闭）。出口进入受限地区时图标显示红色国家代码，国家发生变化时显示琥珀色，打开弹窗即清除。</p>
            <div class="chips"><span>每 15 / 30 / 60 分钟</span><span>只请求 cdn-cgi/trace</span><span>系统通知可选</span></div>`) +
          browser({ img: img.blockedDark, icon, left: 690, top: 70, width: 540, cropH: 640, badge: { text: "HK", color: "#be123c" } }) +
          `<p class="foot">${DISCLAIMER}</p>`,
      }),
  },
  {
    name: "screenshot-4-fixes",
    w: 1280,
    h: 800,
    video: true,
    html: ({ img, icon }) =>
      shell({
        w: 1280, h: 800, theme: "light",
        body:
          left(`${eyebrow(icon)}
            <h1>按严重程度，<br><em>给出能照做的步骤</em></h1>
            <p class="sub">WebRTC 经受限节点、DNS 落到国内、出口与本机时区错位……命中项自动排序，WebRTC 泄露可一键限制为只走代理。</p>
            <div class="chips"><span>出口地区</span><span>IP 类型</span><span>WebRTC</span><span>DNS</span><span>域名连通</span><span>时区</span><span>语言</span><span>字体</span><span>浏览器 / 设备</span></div>`) +
          browser({ img: img.issuesLight, icon, left: 690, top: 70, width: 540, cropTop: 390, cropH: 640, theme: "light" }) +
          `<p class="foot">${DISCLAIMER}</p>`,
      }),
  },
  {
    name: "screenshot-5-privacy",
    w: 1280,
    h: 800,
    video: true,
    html: ({ img, icon }) =>
      shell({
        w: 1280, h: 800, theme: "dark",
        body:
          left(`${eyebrow(icon)}
            <h1>只在你点击时检测，<br><em>结果只存本机</em></h1>
            <ul class="points"><li><div>不申请 proxy、tabs、cookies 权限<small>不向任何网页注入脚本，请求 Anthropic 时不带 Cookie</small></div></li>
            <li><div>修改 WebRTC、发送通知需你单独授权<small>都是可选权限，随时可撤回</small></div></li>
            <li><div>开源（MIT），检测逻辑公开可查<small>无账号、无统计、无埋点</small></div></li></ul>`) +
          browser({ img: img.idleDark, icon, left: 690, top: 77, width: 540, popupScale: 1, cropH: 600, url: "about:blank" }) +
          `<p class="foot">${DISCLAIMER}</p>`,
      }),
  },
  {
    name: "promo-small-440x280",
    w: 440,
    h: 280,
    html: ({ icon }) =>
      shell({
        w: 440, h: 280, theme: "dark",
        body: `<div style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 34px;gap:14px">
          <span class="eyebrow" style="font-size:13px"><img src="${icon}" style="width:30px;height:30px">ClaudeCheck</span>
          <h1 style="font-size:31px;line-height:1.25">Claude 真实出口<br><em>一键自检</em></h1>
          <p style="color:#aab6b6;font-size:13px;letter-spacing:.02em">出口地区 · IP 类型 · WebRTC / DNS 泄露 · 本机指纹</p></div>`,
      }),
  },
  {
    name: "promo-marquee-1400x560",
    w: 1400,
    h: 560,
    html: ({ img, icon }) =>
      shell({
        w: 1400, h: 560, theme: "dark",
        body:
          `<div style="position:absolute;left:84px;top:0;bottom:0;width:640px;display:flex;flex-direction:column;justify-content:center;gap:24px">
            ${eyebrow(icon)}<h1 style="font-size:54px">读取 <em>Claude 真实出口</em><br>节点异常即时提醒</h1>
            <p class="sub">出口地区、IP 类型、WebRTC 与 DNS 泄露、本机指纹，一次看清。开源、无统计，结果只存本机。</p></div>` +
          browser({ img: img.issuesDark, icon, left: 820, top: 46, width: 520, popupScale: 1.08, cropH: 470 }),
      }),
  },
];
