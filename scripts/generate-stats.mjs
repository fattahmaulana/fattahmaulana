// Builds monochrome animated stats.svg and activity.svg from the GitHub GraphQL API.
// Runs inside GitHub Actions (Node 20+, no dependencies).
import fs from "fs";
import path from "path";

const USER = process.env.GH_USER;
const TOKEN = process.env.GITHUB_TOKEN;
const OUT = process.env.OUT_DIR || "dist";
const DAYS = 31;

const MONO = "'JetBrains Mono','Fira Code',Consolas,monospace";
const SANS = "'Inter','Segoe UI',Helvetica,Arial,sans-serif";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (n) => Number(n).toLocaleString("en-US");
const CSS = `
.up{animation:up .9s cubic-bezier(.16,1,.3,1) both}
@keyframes up{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
.orbit{animation:orbit 5s linear infinite}@keyframes orbit{to{stroke-dashoffset:-100}}
@media (prefers-reduced-motion: reduce){*{animation:none!important;opacity:1!important;transform:none!important;stroke-dashoffset:0!important}}`;
const frame = (w, h) => `
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="18" fill="#000" stroke="#222"/>
<rect class="orbit" x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="18" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.2" pathLength="100" stroke-dasharray="10 90" stroke-linecap="round"/>`;

async function getData() {
  if (process.env.MOCK) {
    const days = [];
    const now = Date.now();
    for (let i = 364; i >= 0; i--) days.push({ date: new Date(now - i * 864e5).toISOString().slice(0, 10), contributionCount: Math.max(0, Math.round(Math.random() * 9 - 3)) });
    return {
      followers: 42, repos: 31, stars: 57, commits: 812, prs: 34, issues: 12,
      total: days.reduce((a, d) => a + d.contributionCount, 0), days,
      langs: [["JavaScript", 52], ["PHP", 21], ["Dart", 12], ["TypeScript", 9], ["CSS", 6]],
    };
  }
  const query = `query($login:String!){user(login:$login){
    followers{totalCount}
    repositories(ownerAffiliations:OWNER,isFork:false,first:100,orderBy:{field:PUSHED_AT,direction:DESC}){
      totalCount nodes{stargazerCount languages(first:8,orderBy:{field:SIZE,direction:DESC}){edges{size node{name}}}}}
    contributionsCollection{totalCommitContributions totalPullRequestContributions totalIssueContributions restrictedContributionsCount
      contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json", "User-Agent": "profile-stats" },
    body: JSON.stringify({ query, variables: { login: USER } }),
  });
  const json = await res.json();
  if (json.errors || !json.data?.user) throw new Error(JSON.stringify(json.errors || json));
  const u = json.data.user;
  const cc = u.contributionsCollection;
  const sizes = {};
  for (const r of u.repositories.nodes) for (const e of r.languages.edges) sizes[e.node.name] = (sizes[e.node.name] || 0) + e.size;
  const totalSize = Object.values(sizes).reduce((a, b) => a + b, 0) || 1;
  const langs = Object.entries(sizes).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, s]) => [n, (s / totalSize) * 100]);
  return {
    followers: u.followers.totalCount,
    repos: u.repositories.totalCount,
    stars: u.repositories.nodes.reduce((a, r) => a + r.stargazerCount, 0),
    commits: cc.totalCommitContributions + cc.restrictedContributionsCount,
    prs: cc.totalPullRequestContributions,
    issues: cc.totalIssueContributions,
    total: cc.contributionCalendar.totalContributions,
    days: cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays),
    langs,
  };
}

function statsSvg(d) {
  const W = 1200, H = 300;
  const items = [[d.total, "Contributions (1y)"], [d.commits, "Commits (1y)"], [d.prs, "Pull Requests"], [d.repos, "Repositories"], [d.stars, "Stars Earned"], [d.followers, "Followers"]];
  const cells = items.map(([v, l], i) => {
    const x = 48 + (i % 3) * 210, y = 128 + Math.floor(i / 3) * 104;
    return `<g class="up" style="animation-delay:${(0.2 + i * 0.1).toFixed(2)}s">
<text x="${x}" y="${y}" font-family="${SANS}" font-size="42" font-weight="800" letter-spacing="-1" fill="#fff">${fmt(v)}</text>
<text x="${x}" y="${y + 26}" font-family="${MONO}" font-size="12" letter-spacing="1" fill="#6b6b6b">${esc(l.toUpperCase())}</text></g>`;
  }).join("\n");
  const shades = ["#ffffff", "#d6d6d6", "#a8a8a8", "#7a7a7a", "#555555"];
  const max = Math.max(...d.langs.map((l) => l[1]), 1);
  const bars = d.langs.map(([n, p], i) => {
    const y = 104 + i * 38, w = Math.max(4, (p / max) * 420);
    return `<g class="up" style="animation-delay:${(0.4 + i * 0.12).toFixed(2)}s">
<text x="736" y="${y}" font-family="${SANS}" font-size="15" fill="#fff">${esc(n)}</text>
<text x="1156" y="${y}" text-anchor="end" font-family="${MONO}" font-size="12" fill="#8a8a8a">${p.toFixed(1)}%</text>
<rect x="736" y="${y + 10}" width="420" height="6" rx="3" fill="#161616"/>
<rect class="bar" style="animation-delay:${(0.7 + i * 0.12).toFixed(2)}s" x="736" y="${y + 10}" width="${w.toFixed(1)}" height="6" rx="3" fill="${shades[i]}"/></g>`;
  }).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<style>${CSS}
.bar{transform-box:fill-box;transform-origin:left;animation:grow 1.2s cubic-bezier(.65,0,.35,1) both}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}</style>
${frame(W, H)}
<text class="up" x="48" y="60" font-family="${MONO}" font-size="13" fill="#6b6b6b">// GITHUB STATS</text>
<text class="up" x="736" y="60" font-family="${MONO}" font-size="13" fill="#6b6b6b">// TOP LANGUAGES</text>
<line x1="690" y1="48" x2="690" y2="${H - 48}" stroke="#1f1f1f"/>
${cells}
${bars || `<text x="736" y="120" font-family="${MONO}" font-size="13" fill="#6b6b6b">No language data yet</text>`}
</svg>`;
}

function smooth(pts, lo = -Infinity, hi = Infinity) {
  const cl = (v) => Math.min(hi, Math.max(lo, v));
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, cl(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, cl(p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

function activitySvg(d) {
  const W = 1200, H = 340, x0 = 72, x1 = 1152, y0 = 100, y1 = 270;
  const days = d.days.slice(-DAYS);
  const max = Math.ceil(Math.max(4, ...days.map((x) => x.contributionCount)) / 4) * 4;
  const step = (x1 - x0) / (days.length - 1);
  const pts = days.map((x, i) => [x0 + i * step, y1 - (x.contributionCount / max) * (y1 - y0)]);
  const line = smooth(pts, y0 - 8, y1);
  const area = `${line} L${x1},${y1} L${x0},${y1} Z`;
  const sum = days.reduce((a, x) => a + x.contributionCount, 0);
  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const y = y1 - t * (y1 - y0);
    return `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="#161616"/><text x="${x0 - 14}" y="${y + 4}" text-anchor="end" font-family="${MONO}" font-size="11" fill="#4a4a4a">${Math.round(t * max)}</text>`;
  }).join("");
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const xLabels = days.map((x, i) => (i % 5 === 0 || i === days.length - 1) ? `<text x="${pts[i][0]}" y="${y1 + 26}" text-anchor="middle" font-family="${MONO}" font-size="11" fill="#5c5c5c">${mon[+x.date.slice(5, 7) - 1]} ${x.date.slice(8)}</text>` : "").join("");
  const dots = pts.map((p, i) => `<circle class="dot" style="animation-delay:${(1.2 + i * 0.035).toFixed(3)}s" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" fill="#000" stroke="#fff" stroke-width="1.6"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<path id="p" d="${line}"/></defs>
<style>${CSS}
.line{stroke-dasharray:1;animation:draw 2.2s cubic-bezier(.65,0,.35,1) .3s both}
@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.area{animation:fade 1.2s ease 1.6s both}@keyframes fade{from{opacity:0}to{opacity:1}}
.dot{animation:fade .4s ease both}
.runner{animation:fade .6s ease 2.6s both}</style>
${frame(W, H)}
<text class="up" x="${x0}" y="58" font-family="${MONO}" font-size="13" fill="#6b6b6b">// CONTRIBUTION ACTIVITY</text>
<text class="up" x="${x1}" y="58" text-anchor="end" font-family="${MONO}" font-size="13" fill="#fff">${fmt(sum)} <tspan fill="#6b6b6b">contributions / last ${DAYS} days</tspan></text>
${gridLines}
<path class="area" d="${area}" fill="url(#a)"/>
<path class="line" d="${line}" pathLength="1" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
${dots}
<g class="runner"><circle r="9" fill="#fff" fill-opacity=".15"/><circle r="4" fill="#fff"/>
<animateMotion dur="9s" begin="2.6s" repeatCount="indefinite" calcMode="linear"><mpath href="#p"/></animateMotion></g>
${xLabels}
</svg>`;
}

const data = await getData();
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "stats.svg"), statsSvg(data));
fs.writeFileSync(path.join(OUT, "activity.svg"), activitySvg(data));
console.log(`Wrote stats.svg and activity.svg to ${OUT}`);
