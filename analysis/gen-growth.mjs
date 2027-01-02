// analysis/gen-growth.mjs —— 按 commit 历史统计业务代码 / 单元测试 / JSON / Markdown 四类文件的累计净行数，
// 生成 analysis/code-growth.html（四条增长曲线，横轴 = commit 序号，并标注需求/设计/Step 阶段）。
// 本目录（analysis/）本身不参与统计，保证脚本与报告不虚增任何一类。
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'analysis', 'code-growth.html')
const EXCLUDED_DIR = 'analysis/' // 本目录（脚本 + 输出）不参与统计

const SERIES = [
  { key: 'js', label: '业务代码（.ts / .js / .mjs）', color: '#1f77b4' },
  { key: 'test', label: '单元测试（tests/，含契约）', color: '#9467bd' },
  { key: 'md', label: 'Markdown（.md）', color: '#2ca02c' },
  { key: 'json', label: 'JSON（.json）', color: '#ff7f0e' },
]

// 阶段标记：基于 git 历史（LLM 分析后 hardcode）。用短哈希定位，稳定不受过滤/新增 commit 影响。
// 需求分析 = 需求基线 + 评审 + D01–D52 决策；设计 = 02 定稿及后续修订 + 03 计划 + 架构图。
const PHASES = [
  { hash: '8c7e027', label: '需求分析阶段' },
  { hash: '435979e', label: '设计阶段' },
  { hash: 'c92fabd', label: 'S1' },
  { hash: 'd82ef85', label: 'S2' },
  { hash: 'ca15671', label: 'S3' },
  { hash: 'dbd1c75', label: 'S4' },
  { hash: '8345d9a', label: 'S5' },
  { hash: '2f9cea0', label: 'S6' },
  { hash: '8586d0f', label: 'S7' },
  { hash: '7a32d5b', label: 'S8' },
  { hash: '4f2eb39', label: 'S9' },
  { hash: 'c7c610d', label: 'S10' },
  { hash: '6551c46', label: 'S11' },
  { hash: '1de9dfd', label: 'S12' },
  { hash: 'a4c14bf', label: 'S13' },
  { hash: '3302de2', label: 'S14' },
  { hash: '01d66af', label: 'S15' },
  { hash: '49db470', label: 'S16' },
  { hash: '4093831', label: 'S17-19' },
  { hash: 'c4c0c24', label: 'S20+22' },
  { hash: '4cb4f98', label: 'S21' },
  { hash: '595e7e8', label: 'S23+24' },
  { hash: '4b33e83', label: 'S25' },
  { hash: '92cd277', label: 'S26+27+29' },
  { hash: 'd6bc0dd', label: 'S28' },
  { hash: '12cf287', label: 'S30' },
  { hash: '6f51048', label: 'S31-33' },
  { hash: '3bffff9', label: 'S34-35' },
  { hash: '15b1ab9', label: 'S36-37' },
  { hash: '8e86a9b', label: 'S38-39' },
  { hash: 'b18cd0b', label: 'S40' },
  { hash: '27ef23b', label: 'S41-44' },
  { hash: '0ad31ee', label: 'S45-48' },
  { hash: 'e15ba58', label: 'S49-50' },
  { hash: 'bc7855b', label: '收尾' },
  { hash: '502569d', label: '反馈处理' },
]

function categorize(path) {
  const p = path.toLowerCase()
  if (p.startsWith('tests/')) return 'test' // 单元测试目录整体（含契约 .mjs + fixture .json）
  if (p.endsWith('.ts') || p.endsWith('.js') || p.endsWith('.mjs')) return 'js'
  if (p.endsWith('.json')) return 'json'
  if (p.endsWith('.md')) return 'md'
  return null
}

const log = execFileSync(
  'git',
  ['-C', ROOT, '-c', 'core.quotepath=false', 'log', '--reverse', '--numstat', '--format=@@%h'],
  { encoding: 'utf8' },
)

const all = []
let cur = null
let seq = 0
for (const line of log.split('\n')) {
  if (line.startsWith('@@') && line.length > 2) {
    if (cur) all.push(cur)
    cur = { hash: line.slice(2).trim(), fullIdx: seq++, add: { js: 0, test: 0, json: 0, md: 0 }, del: { js: 0, test: 0, json: 0, md: 0 } }
    continue
  }
  if (!cur) continue
  const parts = line.split('\t')
  if (parts.length !== 3) continue
  const [a, d, p] = parts
  if (a === '-' || d === '-') continue // 二进制
  if (p.startsWith(EXCLUDED_DIR)) continue // 本目录不参与统计
  const cat = categorize(p)
  if (!cat) continue
  cur.add[cat] += Number(a)
  cur.del[cat] += Number(d)
}
if (cur) all.push(cur)

// 只保留「对三类文件有实际改动」的 commit：跳过纯 analysis/、纯 .yml/.yaml 等不影响曲线的提交，
// 使横轴 commit 序号 N 不随本脚本/报告自身的提交而漂移（图表可复现、幂等）。
const relevant = all.filter((c) => c.add.js + c.del.js + c.add.test + c.del.test + c.add.json + c.del.json + c.add.md + c.del.md > 0)

const N = relevant.length
const totals = { js: 0, test: 0, json: 0, md: 0 }
const cum = { js: [], test: [], json: [], md: [] }
for (const c of relevant) {
  for (const key of ['js', 'test', 'json', 'md']) {
    totals[key] += c.add[key] - c.del[key]
    cum[key].push(totals[key])
  }
}

// 阶段标记 → 映射到 relevant 下标（fullIdx 先于该阶段的 relevant 数量）
const phaseMarks = []
for (const ph of PHASES) {
  const target = all.find((c) => c.hash === ph.hash)
  if (!target) continue
  phaseMarks.push({ label: ph.label, relIdx: relevant.filter((c) => c.fullIdx < target.fullIdx).length })
}

// 文本统计
console.log(`业务代码（.ts/.js/.mjs）: ${totals.js} 行`)
console.log(`单元测试（tests/）: ${totals.test} 行`)
console.log(`JSON（.json）: ${totals.json} 行`)
console.log(`Markdown（.md）: ${totals.md} 行`)
console.log(`commit 数: ${N}`)

// ---- 生成 SVG / HTML ----
const W = 1700
const H = 880
const L = 110
const R = 70
const T = 40
const B = 160
const pw = W - L - R
const ph = H - T - B

function nice(v) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p
  return 10 * p
}
const yMax = Math.max(nice(Math.max(totals.js, totals.test, totals.json, totals.md)), 10)

const X = (i) => L + (N > 1 ? (pw * i) / (N - 1) : pw / 2)
const Y = (v) => T + ph - (ph * v) / yMax

const svg = []
svg.push(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'Microsoft YaHei', 'PingFang SC', sans-serif">`,
)
// 网格 + y 轴标签
for (let g = 0; g <= 5; g++) {
  const val = (yMax * g) / 5
  const yy = Y(val)
  svg.push(
    `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${W - R}" y2="${yy.toFixed(1)}" stroke="#e3e6ea" stroke-width="1"/>`,
  )
  svg.push(
    `<text x="${L - 14}" y="${(yy + 6).toFixed(1)}" text-anchor="end" font-size="15" fill="#5a6472">${Math.round(val)}</text>`,
  )
}
// 阶段边界虚线
for (const m of phaseMarks) {
  if (m.relIdx <= 0) continue
  const x = X(m.relIdx)
  svg.push(
    `<line x1="${x.toFixed(1)}" y1="${T}" x2="${x.toFixed(1)}" y2="${Y(0).toFixed(1)}" stroke="#d8dce1" stroke-width="1" stroke-dasharray="4 4"/>`,
  )
}
// 四条累计曲线
for (const s of SERIES) {
  const pts = cum[s.key].map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')
  svg.push(`<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round"/>`)
  const lx = X(N - 1)
  const ly = Y(totals[s.key])
  svg.push(`<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4" fill="${s.color}"/>`)
  svg.push(
    `<text x="${lx.toFixed(1)}" y="${(ly - 14).toFixed(1)}" text-anchor="middle" font-size="16" font-weight="bold" fill="${s.color}">${totals[s.key]}</text>`,
  )
}
// 坐标轴
svg.push(
  `<line x1="${L}" y1="${Y(0).toFixed(1)}" x2="${W - R}" y2="${Y(0).toFixed(1)}" stroke="#33404f" stroke-width="1.5"/>`,
)
svg.push(`<line x1="${L}" y1="${T}" x2="${L}" y2="${Y(0).toFixed(1)}" stroke="#33404f" stroke-width="1.5"/>`)
// x 轴数字刻度：0, 10, 20, ...
for (let i = 0; i < N; i += 10) {
  const x = X(i)
  svg.push(
    `<line x1="${x.toFixed(1)}" y1="${Y(0).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(Y(0) + 6).toFixed(1)}" stroke="#33404f" stroke-width="1.5"/>`,
  )
  svg.push(
    `<text x="${x.toFixed(1)}" y="${(Y(0) + 26).toFixed(1)}" text-anchor="middle" font-size="15" fill="#33404f">${i}</text>`,
  )
}
// 阶段标签：居中于每个阶段的跨度
for (let k = 0; k < phaseMarks.length; k++) {
  const start = phaseMarks[k].relIdx
  const end = k + 1 < phaseMarks.length ? phaseMarks[k + 1].relIdx : N
  const cx = X((start + end) / 2)
  svg.push(
    `<text x="${cx.toFixed(1)}" y="${(Y(0) + 52).toFixed(1)}" text-anchor="middle" font-size="16" fill="#5a6472">${phaseMarks[k].label}</text>`,
  )
}
svg.push('</svg>')

const legendItems = SERIES.map(
  (s) => `<span class="item"><i style="background:${s.color}"></i> ${s.label}：<b>${totals[s.key]}</b> 行</span>`,
).join('')

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>agent-org 代码增长曲线</title>
<style>
  body { margin: 0; padding: 28px 32px; background: #fff; color: #1a1f24; font-family: system-ui, 'Microsoft YaHei', 'PingFang SC', sans-serif; }
  h1 { font-size: 22px; margin: 0 0 6px; }
  .sub { color: #5a6472; font-size: 13px; margin-bottom: 16px; line-height: 1.6; }
  .legend { font-size: 14px; color: #33404f; margin-bottom: 12px; }
  .legend .item { display: block; margin-bottom: 6px; }
  .legend i { display: inline-block; width: 14px; height: 10px; margin-right: 6px; vertical-align: middle; }
  svg { width: 100%; height: auto; display: block; }
  .note { color: #8a94a0; font-size: 12px; margin-top: 14px; line-height: 1.6; }
</style>
</head>
<body>
  <h1>agent-org 代码增长曲线</h1>
  <div class="sub">按 commit 序号（0 ~ ${N - 1}，仅含对统计文件有改动的 commit，旧 → 新）统计累计净行数（新增 − 删除）。analysis/ 目录本身不参与统计。</div>
  <div class="legend">${legendItems}</div>
  ${svg.join('')}
  <div class="note">说明：净行数 = 新增 − 删除，重构 commit（去重）会使曲线下凹，格式化 commit（长行拆行）会使行数虚增；阶段划分（需求分析 / 设计 / S1–S50 / 收尾 / 反馈处理）为依据 git 历史人工标注的近似边界。由 analysis/gen-growth.mjs 生成。</div>
</body>
</html>
`

writeFileSync(OUT, html, 'utf8')
console.log(`已生成: ${OUT}`)
