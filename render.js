// 監視カメラの映像を Canvas 2D で描く。低解像度で描いて引き伸ばし、ノイズ・走査線・魚眼で防犯カメラらしくする。
// 絵は img/*.webp（art/ で生成）。画像が読めない時だけ、昔のコード描きの絵に戻る。
import { viewing, clock } from './core.js'

const W = 320, H = 240
let cv, cx, sc, sx, noise = [], lastGhost = null, lastGhostAt = -9, switchAt = -9, lastView = '', scareAt = -9

export function initRender(canvas) {
  if (!Object.keys(IMG).length) preloadImages()
  cv = canvas; cv.width = W; cv.height = H; cx = cv.getContext('2d')
  sc = document.createElement('canvas'); sc.width = W; sc.height = H; sx = sc.getContext('2d')
  for (let k = 0; k < 4; k++) {
    const n = document.createElement('canvas'); n.width = 160; n.height = 120; const c = n.getContext('2d'), im = c.createImageData(160, 120)
    for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255 }
    c.putImageData(im, 0, 0); noise.push(n)
  }
  lastGhost = document.createElement('canvas'); lastGhost.width = W; lastGhost.height = H
}
// ---------- 画像 ----------
const IMG = {}, TINT = {}
const NAMES = ['bg_cam1','bg_cam2','bg_cam3','bg_cam4','bg_cam5','bg_office','g_white_f','g_white_up','g_faceless','g_shadow','g_emp_b','g_emp_peek','g_fake_stare','g_fake_neck','g_cam_face','g_cam_far','d_white_up','d_faceless','d_fake_neck','d_shadow','d_emp_peek']
  .concat(['salary','student','granny','night','half','banana','hurry','manager'].flatMap(k => ['c_' + k + '_f', 'c_' + k + '_b']))
export function preloadImages() {
  return Promise.all(NAMES.map(n => new Promise(res => { const i = new Image(); i.onload = i.onerror = () => res(); i.src = 'img/' + n + '.webp'; IMG[n] = i })))
}
const ok = n => !!(IMG[n] && IMG[n].complete && IMG[n].naturalWidth)
// 人の絵は監視カメラの青緑に寄せた物を1回だけ作る
function tinted(n) {
  if (TINT[n]) return TINT[n]
  const i = IMG[n], c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight
  const x = c.getContext('2d'); x.drawImage(i, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(14,34,34,.30)'; x.fillRect(0, 0, c.width, c.height)
  return (TINT[n] = c)
}
// 足元 (x,y) に高さ h で描く
function sprite(c, n, x, y, h, o = {}) {
  const t = tinted(n), w = t.width * h / t.height
  c.save(); c.globalAlpha = o.alpha ?? 1; c.translate(x, y); if (o.rot) c.rotate(o.rot)
  c.drawImage(t, -w / 2, -h, w, h); c.restore()
}
const LOOKNAME = new Map()

export const ghostShot = () => lastGhostAt > -9 ? lastGhost : null
export function resetRender() { lastGhostAt = -9; scareAt = -9 }

const lerp = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k))
const prog = (G, g) => g.dur > 0 ? Math.max(0, Math.min(1, (G.t - g.t0) / g.dur)) : 1
const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }

// ---------- 人の形 ----------
const LOOK = {
  salary: { top: '#2a2d36', bot: '#1d1f26', shirt: '#cfd3d8', hair: '#121212' },
  student: { top: '#6b6f73', bot: '#2b3140', hair: '#1a1410' },
  granny: { top: '#6a4f73', bot: '#4b4450', hair: '#bdbab4', short: 0.86 },
  night: { top: '#b4642a', bot: '#3c3a33', hair: '#15120f' },
  half: { top: '#6b5340', bot: '#2e2a26', hair: '#2b2622' },
  banana: { top: '#4f6b4c', bot: '#2b2b2b', hair: '#0f0f0f', bananas: true },
  hurry: { top: '#3f5b85', bot: '#1f2430', hair: '#1a1a1a' },
  manager: { top: '#2f5a3a', bot: '#1f2a22', shirt: '#e5e5e5', hair: '#202020', apron: '#2f6d3e' },
  employee: { top: '#2f5a3a', bot: '#1f2a22', shirt: '#e5e5e5', hair: '#0b0b0b', apron: '#2f6d3e', cap: '#2f6d3e' },
}
for (const k in LOOK) LOOKNAME.set(LOOK[k], k)
function person(c, x, y, s, o = {}) {
  const L = o.look || LOOK.salary, kn = LOOKNAME.get(L)
  const nm = kn === 'employee' ? 'g_emp_b' : o.stare && ok('g_fake_stare') ? ((o.headRot || 0) > 1.57 && ok('g_fake_neck') ? 'g_fake_neck' : 'g_fake_stare') : kn ? 'c_' + kn + (o.facing === 'back' ? '_b' : '_f') : ''
  if (nm && ok(nm)) {
    const hh = 92 * s * (L.short || 1) * (o.tall || 1) * 1.06, ph = o.walk == null ? 0 : Math.sin(o.walk)
    c.save(); c.globalAlpha = o.alpha ?? 1
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(x, y, hh * 0.16, hh * 0.035, 0, 0, 7); c.fill(); c.restore()
    const by = y - Math.abs(ph) * 1.2 * s, rot = ph * 0.02 + (o.wave ? Math.sin(performance.now() / 120) * 0.04 : 0)
    return sprite(c, nm, x + (nm[0] === 'c' ? (o.headDx || 0) * hh * 0.12 : 0), by, hh, { alpha: o.alpha, rot })
  }
  const h = 92 * s * (L.short || 1) * (o.tall || 1), w = h * 0.3
  const ph = o.walk == null ? 0 : Math.sin(o.walk), sw = ph * w * 0.35
  c.save(); c.globalAlpha = o.alpha ?? 1
  // 影
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(x, y, w * 0.8, w * 0.18, 0, 0, 7); c.fill()
  // 脚
  c.fillStyle = L.bot
  c.fillRect(x - w * 0.32 + sw * 0.4, y - h * 0.46, w * 0.27, h * 0.46)
  c.fillRect(x + w * 0.05 - sw * 0.4, y - h * 0.46, w * 0.27, h * 0.46)
  // 胴
  c.fillStyle = L.top; rr(c, x - w * 0.5, y - h * 0.83, w, h * 0.42, w * 0.18); c.fill()
  if (L.shirt) { c.fillStyle = L.shirt; c.fillRect(x - w * 0.08, y - h * 0.83, w * 0.16, h * 0.2) }
  if (L.apron) { c.fillStyle = L.apron; c.fillRect(x - w * 0.42, y - h * 0.7, w * 0.84, h * 0.34) }
  // 腕
  c.fillStyle = L.top
  const wave = o.wave ? 1 : 0
  c.fillRect(x - w * 0.62, y - h * 0.8 - sw * 0.2, w * 0.18, h * 0.36)
  if (wave) c.fillRect(x + w * 0.46, y - h * 1.05, w * 0.17, h * 0.34)
  else if (o.reach) c.fillRect(x + w * 0.46, y - h * 0.84, w * 0.5 * o.reach + w * 0.17, w * 0.17)
  else c.fillRect(x + w * 0.44, y - h * 0.8 + sw * 0.2, w * 0.18, h * 0.36)
  if (L.bananas) { c.strokeStyle = '#e8cf45'; c.lineWidth = Math.max(1, w * 0.12); for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(x - w * 0.55, y - h * 0.48 + i * w * 0.08, w * 0.3, 0.2, 1.6); c.stroke() } }
  // 頭
  const hx = x + (o.headDx || 0) * w, hy = y - h * 0.92, hr = w * 0.36
  c.fillStyle = o.skin || '#c9a58a'; c.beginPath(); c.ellipse(hx, hy, hr * 0.9, hr, o.headRot || 0, 0, 7); c.fill()
  if (L.cap) { c.fillStyle = L.cap; c.fillRect(hx - hr, hy - hr * 1.05, hr * 2, hr * 0.55) }
  c.fillStyle = L.hair; c.beginPath(); c.ellipse(hx, hy - hr * 0.35, hr * 0.95, hr * 0.7, 0, Math.PI, 0); c.fill()
  if (o.facing === 'back') { c.beginPath(); c.ellipse(hx, hy, hr * 0.92, hr * 0.95, 0, 0, 7); c.fill() }
  if (o.stare) { c.fillStyle = '#050505'; c.beginPath(); c.arc(hx - hr * 0.33, hy, hr * 0.2, 0, 7); c.arc(hx + hr * 0.33, hy, hr * 0.2, 0, 7); c.fill(); c.fillRect(hx - hr * 0.25, hy + hr * 0.45, hr * 0.5, hr * 0.12) }
  c.restore()
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath() }

// 白い服の女: 長い黒髪が顔を隠す。顔を上げると白い顔と黒い目
function whiteWoman(c, x, y, s, faceUp, sway, t) {
  if (ok('g_white_f')) {
    c.save(); c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(x, y, 104 * s * 0.18, 104 * s * 0.035, 0, 0, 7); c.fill(); c.restore()
    return sprite(c, faceUp && ok('g_white_up') ? 'g_white_up' : 'g_white_f', x, y, 104 * s * 1.06, { rot: sway * 0.03 })
  }
  const h = 104 * s, w = h * 0.26
  c.save()
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(x, y, w, w * 0.2, 0, 0, 7); c.fill()
  c.translate(x, y); c.rotate(sway * 0.05)
  const g = c.createLinearGradient(0, -h, 0, 0); g.addColorStop(0, '#e9ebe6'); g.addColorStop(1, '#b9bdb6')
  c.fillStyle = g; c.beginPath(); c.moveTo(-w * 0.35, -h * 0.82); c.lineTo(w * 0.35, -h * 0.82); c.lineTo(w * 0.62, -h * 0.03); c.lineTo(-w * 0.62, -h * 0.03); c.closePath(); c.fill()
  c.fillStyle = '#d8dad5'; c.fillRect(-w * 0.52, -h * 0.8, w * 0.13, h * 0.42); c.fillRect(w * 0.4, -h * 0.8, w * 0.13, h * 0.42)
  c.fillStyle = '#cfd1cc'; c.fillRect(-w * 0.2, -h * 0.05, w * 0.12, h * 0.05); c.fillRect(w * 0.08, -h * 0.05, w * 0.12, h * 0.05)
  const hy = -h * 0.9, hr = w * 0.33
  c.fillStyle = '#e4e2dc'; c.beginPath(); c.ellipse(0, hy, hr * 0.85, hr * 1.05, 0, 0, 7); c.fill()
  c.fillStyle = '#060606'
  if (faceUp) {
    c.beginPath(); c.ellipse(0, hy - hr * 0.3, hr * 1.05, hr * 0.85, 0, Math.PI, 0); c.fill()
    c.fillRect(-hr * 1.05, hy - hr * 0.3, hr * 0.35, h * 0.45); c.fillRect(hr * 0.7, hy - hr * 0.3, hr * 0.35, h * 0.45)
    c.beginPath(); c.ellipse(-hr * 0.33, hy + hr * 0.05, hr * 0.17, hr * 0.22, 0, 0, 7); c.ellipse(hr * 0.33, hy + hr * 0.05, hr * 0.17, hr * 0.22, 0, 0, 7); c.fill()
  } else {
    c.beginPath(); c.ellipse(0, hy - hr * 0.1, hr * 1.1, hr * 1.2, 0, 0, 7); c.fill()
    c.fillRect(-hr * 1.1, hy - hr * 0.1, hr * 2.2, h * 0.42 + Math.sin(t * 0.7) * 2)
  }
  c.restore()
}
function faceless(c, x, y, s, t) {
  if (ok('g_faceless')) return sprite(c, 'g_faceless', x, y, 128 * s * 1.06)
  const h = 128 * s, w = h * 0.24
  c.save()
  c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(x, y, w, w * 0.2, 0, 0, 7); c.fill()
  c.fillStyle = '#121316'; rr(c, x - w * 0.5, y - h * 0.86, w, h * 0.86, w * 0.2); c.fill()
  c.fillStyle = '#0b0c0e'; c.fillRect(x - w * 0.62, y - h * 0.8, w * 0.16, h * 0.5); c.fillRect(x + w * 0.46, y - h * 0.8, w * 0.16, h * 0.5)
  const hy = y - h * 0.94, hr = w * 0.38
  const g = c.createRadialGradient(x, hy, 1, x, hy, hr * 1.2); g.addColorStop(0, '#e6e3dc'); g.addColorStop(1, '#a8a49b')
  c.fillStyle = g; c.beginPath(); c.ellipse(x, hy, hr * 0.8, hr * 1.12, 0, 0, 7); c.fill()
  c.restore()
}
function shadowFig(c, x, y, s, a) {
  const h = 100 * s
  if (ok('g_shadow')) return sprite(c, 'g_shadow', x, y, h * 1.1, { alpha: a })
  c.save(); c.globalAlpha = a
  const g = c.createRadialGradient(x, y - h * 0.55, 2, x, y - h * 0.55, h * 0.6); g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(0.6, 'rgba(0,0,0,.8)'); g.addColorStop(1, 'rgba(0,0,0,0)')
  c.fillStyle = g; c.beginPath(); c.ellipse(x, y - h * 0.5, h * 0.2, h * 0.52, 0, 0, 7); c.fill()
  c.beginPath(); c.arc(x, y - h * 1.0, h * 0.12, 0, 7); c.fill()
  c.restore()
}
function bigFace(c, k, t) {
  if (ok('g_cam_face') && ok('g_cam_far')) {
    // 奥に小さく立つ姿 → 近づくと画面いっぱいの顔
    const F = IMG.g_cam_face, A = IMG.g_cam_far
    c.save()
    if (k < 0.4) { c.globalAlpha = 0.55 + k; c.drawImage(A, 0, 0, W, H) }
    else { const z = lerp(0.9, 1.25, k), w = W * z, h = w * F.naturalHeight / F.naturalWidth, jx = Math.sin(t * 13) * k * 1.5; c.globalAlpha = Math.min(1, 0.3 + k); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.drawImage(F, (W - w) / 2 + jx, (H - h) * 0.4, w, h) }
    c.restore(); return
  }
  // カメラの中の女の顔。k: 0=奥に小さく 1=画面いっぱい。輪郭はぼかし、目はくぼんだ暗がりにする（漫画の顔にしない）
  const r = lerp(14, 130, k), x = W / 2 + Math.sin(t * 13) * k * 1.5, y = lerp(96, 128, k)
  c.save()
  const hair = c.createRadialGradient(x, y - r * 0.1, r * 0.4, x, y, r * 1.5); hair.addColorStop(0, 'rgba(4,4,4,.95)'); hair.addColorStop(1, 'rgba(4,4,4,0)')
  c.fillStyle = hair; c.fillRect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.4)
  const skin = c.createRadialGradient(x, y + r * 0.05, r * 0.05, x, y + r * 0.1, r * 0.85); skin.addColorStop(0, 'rgba(214,212,204,.95)'); skin.addColorStop(0.7, 'rgba(160,158,150,.85)'); skin.addColorStop(1, 'rgba(60,60,58,0)')
  c.fillStyle = skin; c.beginPath(); c.ellipse(x, y + r * 0.08, r * 0.62, r * 0.9, 0, 0, 7); c.fill()
  for (const s of [-1, 1]) {
    const ex = x + s * r * 0.24, ey = y - r * 0.08
    const eg = c.createRadialGradient(ex, ey, 0, ex, ey, r * 0.2); eg.addColorStop(0, 'rgba(0,0,0,1)'); eg.addColorStop(0.55, 'rgba(10,10,10,.85)'); eg.addColorStop(1, 'rgba(40,40,40,0)')
    c.fillStyle = eg; c.beginPath(); c.ellipse(ex, ey, r * 0.2, r * 0.17, 0, 0, 7); c.fill()
  }
  const mg = c.createLinearGradient(x, y + r * 0.4, x, y + r * 0.62); mg.addColorStop(0, 'rgba(20,16,16,0)'); mg.addColorStop(0.5, 'rgba(20,16,16,' + (0.5 + k * 0.4) + ')'); mg.addColorStop(1, 'rgba(20,16,16,0)')
  c.fillStyle = mg; c.fillRect(x - r * 0.16, y + r * 0.4, r * 0.32, r * 0.22)
  c.fillStyle = 'rgba(3,3,3,.92)'
  for (let i = 0; i < 9; i++) { const hx = x - r * 0.72 + i * r * 0.05 + (i > 4 ? r * 0.98 : 0), w = r * (0.05 + hash(i) * 0.06); c.fillRect(hx, y - r * 0.9, w, r * (1.3 + hash(i + 3) * 0.9)) }
  c.restore()
}

// ---------- 背景 ----------
const bgCache = {}
function bg(cam, dark) {
  const key = cam + (dark ? 'd' : '')
  if (bgCache[key]) return bgCache[key]
  const b = document.createElement('canvas'); b.width = W; b.height = H; const c = b.getContext('2d')
  const useImg = ok('bg_cam' + cam)
  if (useImg) c.drawImage(IMG['bg_cam' + cam], 0, 0, W, H); else DRAW_BG[cam](c)
  if (dark) { c.fillStyle = 'rgba(0,12,4,.86)'; c.fillRect(0, 0, W, H); c.fillStyle = 'rgba(60,200,90,.12)'; c.fillRect(W - 60, 8, 40, 12) }
  return useImg ? (bgCache[key] = b) : b
}
const DRAW_BG = {
  1(c) { // 駐車場
    c.fillStyle = '#05070b'; c.fillRect(0, 0, W, 96)
    const gr = c.createLinearGradient(0, 96, 0, H); gr.addColorStop(0, '#1c1d1f'); gr.addColorStop(1, '#2b2a28'); c.fillStyle = gr; c.fillRect(0, 96, W, H)
    c.fillStyle = '#26282c'; c.fillRect(198, 34, 122, 104); c.fillStyle = '#e9f0e2'; c.fillRect(214, 56, 92, 50); c.fillStyle = '#cfe5c7'; c.fillRect(236, 106, 40, 32)
    c.fillStyle = '#1b5e3a'; c.fillRect(204, 38, 110, 14); c.fillStyle = '#f1f1e6'; c.font = 'bold 9px sans-serif'; c.fillText('24H  SUPER', 226, 48)
    for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(180,200,190,' + (0.25 + hash(i) * 0.2) + ')'; c.fillRect(216 + i * 15, 60, 10, 4) }
    c.strokeStyle = 'rgba(220,220,210,.35)'; c.lineWidth = 1
    for (let i = -3; i < 7; i++) { c.beginPath(); c.moveTo(40 + i * 34, 112); c.lineTo(-40 + i * 62, H); c.stroke() }
    for (const [x, y, s] of [[60, 150, 1.1], [150, 128, 0.8], [8, 200, 1.4]]) { c.fillStyle = '#16181c'; rr(c, x, y, 60 * s, 24 * s, 6 * s); c.fill(); c.fillStyle = '#0d0f12'; rr(c, x + 10 * s, y - 14 * s, 38 * s, 18 * s, 5 * s); c.fill(); c.fillStyle = 'rgba(150,160,170,.25)'; c.fillRect(x + 14 * s, y - 11 * s, 30 * s, 9 * s) }
    for (const [x, y] of [[112, 60], [30, 70]]) { c.fillStyle = '#3a3a38'; c.fillRect(x, y, 3, 60); const g = c.createRadialGradient(x, y + 70, 2, x, y + 70, 70); g.addColorStop(0, 'rgba(255,170,80,.32)'); g.addColorStop(1, 'rgba(255,170,80,0)'); c.fillStyle = g; c.fillRect(x - 80, y, 160, 150); c.fillStyle = '#ffcf8a'; c.fillRect(x - 6, y - 2, 14, 4) }
  },
  2(c) { // 正面入口（中から自動ドアを見下ろす）
    const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#c8cbc3'); gr.addColorStop(1, '#9fa39b'); c.fillStyle = gr; c.fillRect(0, 0, W, H)
    c.fillStyle = '#d7d9d2'; c.fillRect(0, 150, W, 90)
    for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#cfd1ca' : '#c4c6bf'; c.beginPath(); c.moveTo(i * 40, 150); c.lineTo(i * 40 + 40, 150); c.lineTo(i * 60 + 20, H); c.lineTo(i * 60 - 40, H); c.fill() }
    c.fillStyle = '#5d625b'; c.fillRect(96, 46, 128, 122)
    c.fillStyle = '#3d3f3a'; rr(c, 120, 168, 80, 16, 3); c.fill()
    c.fillStyle = '#6b7f8c'; for (let i = 0; i < 4; i++) rr(c, 24, 150 - i * 7, 40, 8, 2), c.fill()
    c.fillStyle = '#2c2f2b'; c.fillRect(250, 120, 50, 60); c.fillStyle = '#e85c3a'; c.fillRect(256, 126, 38, 10)
  },
  3(c) { // 売場
    const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#d9dbd4'); gr.addColorStop(1, '#b9bab3'); c.fillStyle = gr; c.fillRect(0, 0, W, H)
    c.fillStyle = '#c4c6bf'; c.beginPath(); c.moveTo(0, H); c.lineTo(130, 92); c.lineTo(190, 92); c.lineTo(W, H); c.fill()
    c.fillStyle = '#2a3b3a'; c.fillRect(110, 40, 100, 52); for (let i = 0; i < 5; i++) { c.fillStyle = 'rgba(200,240,240,.75)'; c.fillRect(113 + i * 19.5, 44, 16, 44); for (let j = 0; j < 4; j++) { c.fillStyle = ['#d24','#3a7','#eb3','#47c'][(i + j) % 4]; c.fillRect(115 + i * 19.5, 48 + j * 10, 12, 5) } }
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const x0 = side < 0 ? 0 : W, xn = side < 0 ? 128 - k * 6 : 192 + k * 6
        c.fillStyle = '#7d817b'; c.beginPath(); c.moveTo(x0, 20 + k * 40); c.lineTo(xn, 40 + k * 2); c.lineTo(xn, 96); c.lineTo(x0, H - 10 - k * 30); c.fill()
        for (let r = 0; r < 5; r++) {
          const f = r / 5
          for (let q = 0; q < 10; q++) {
            const u = q / 10, x = lerp(x0, xn, u), yT = lerp(20 + k * 40, 40, u), yB = lerp(H - 10 - k * 30, 96, u), y = lerp(yT, yB, f + 0.05), hgt = (yB - yT) / 7
            c.fillStyle = ['#c43c32', '#e8b830', '#3c7a4a', '#3f63a8', '#e8e4d8', '#a05a2c'][Math.floor(hash(q * 7 + r * 13 + k * 31 + side * 3) * 6)]
            c.fillRect(x, y, Math.max(2, (1 - u) * 14), hgt * 0.8)
          }
        }
      }
    }
    c.fillStyle = '#4a4e4a'; c.beginPath(); c.moveTo(230, 200); c.lineTo(W, 175); c.lineTo(W, H); c.lineTo(214, H); c.fill()
    c.fillStyle = '#20262a'; c.fillRect(262, 168, 22, 14); c.fillStyle = '#5ac87a'; c.fillRect(265, 171, 16, 6)
    c.fillStyle = '#f7f2c8'; c.fillRect(140, 6, 40, 4)
  },
  4(c) { // 倉庫・搬入口
    c.fillStyle = '#4b4c48'; c.fillRect(0, 0, W, H)
    c.fillStyle = '#5c5d58'; c.beginPath(); c.moveTo(0, H); c.lineTo(90, 128); c.lineTo(230, 128); c.lineTo(W, H); c.fill()
    c.fillStyle = '#6f716b'; c.fillRect(96, 36, 128, 92); for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#62645f' : '#777972'; c.fillRect(96, 36 + i * 7.6, 128, 3.8) }
    c.fillStyle = '#d8b43a'; c.fillRect(96, 124, 128, 4)
    const box = (x, y, w, h) => { c.fillStyle = '#9a7445'; c.fillRect(x, y, w, h); c.fillStyle = '#b58a54'; c.fillRect(x, y, w, h * 0.18); c.fillStyle = '#7a5a33'; c.fillRect(x + w * 0.45, y, w * 0.1, h) }
    for (const [x, y, w, h] of [[8, 120, 60, 44], [14, 76, 50, 44], [20, 40, 40, 36], [250, 128, 62, 48], [256, 84, 52, 44], [70, 170, 70, 60], [196, 186, 66, 54], [232, 120, 26, 22]]) box(x, y, w, h)
    c.fillStyle = '#f2f4ea'; c.fillRect(120, 8, 80, 4)
  },
  5(c) { // 監視室前の通路
    c.fillStyle = '#a9aca4'; c.fillRect(0, 0, W, H)
    c.fillStyle = '#8f928a'; c.beginPath(); c.moveTo(60, H); c.lineTo(140, 110); c.lineTo(180, 110); c.lineTo(290, H); c.fill()
    c.fillStyle = '#c1c4bc'; c.beginPath(); c.moveTo(0, 0); c.lineTo(140, 60); c.lineTo(140, 110); c.lineTo(60, H); c.lineTo(0, H); c.fill()
    for (let i = 0; i < 4; i++) { c.fillStyle = '#6e7d8a'; const x = 10 + i * 30, y = 30 + i * 9; c.fillRect(x, y, 24 - i * 3, 140 - i * 26); c.fillStyle = '#56636e'; c.fillRect(x + 4, y + 10, 14 - i * 2, 2) }
    c.fillStyle = '#1d1f1d'; c.fillRect(146, 64, 30, 46); c.fillStyle = '#2fa55a'; c.fillRect(150, 56, 22, 7)
    c.fillStyle = '#b8bbb3'; c.beginPath(); c.moveTo(W, 0); c.lineTo(180, 60); c.lineTo(180, 110); c.lineTo(290, H); c.lineTo(W, H); c.fill()
    c.fillStyle = '#7e715f'; c.beginPath(); c.moveTo(228, 64); c.lineTo(296, 30); c.lineTo(296, 220); c.lineTo(228, 170); c.fill()
    c.fillStyle = '#1a1c1e'; c.beginPath(); c.moveTo(246, 70); c.lineTo(282, 54); c.lineTo(282, 92); c.lineTo(246, 100); c.fill()
    c.fillStyle = '#c9c2a8'; c.fillRect(236, 118, 6, 4)
  },
}

function officeImage(c, G, t, ofx) {
  const lit = G.power > 0, door = G.ghosts.find(g => g.loc === 5 && (g.st === 'ATTEMPTING_ENTRY' || g.st === 'BLOCKED'))
  const shake = door && door.st === 'ATTEMPTING_ENTRY' ? Math.sin(t * 40) * 1.5 : 0
  const B = IMG.bg_office, k = B.naturalWidth / W
  c.drawImage(B, 0, 0, W, H)
  // モニターの砂嵐は動かす・停電では消す
  for (const [x, y, w, h] of [[22, 122, 62, 54], [102, 130, 46, 40]]) {
    if (lit) { c.globalAlpha = 0.55; c.drawImage(noise[(t * 20 | 0) % 4], x, y, w, h); c.globalAlpha = 1 } else { c.fillStyle = '#050606'; c.fillRect(x, y, w, h) }
  }
  // 時計
  const { h, m } = clock(G.t), a1 = h / 12 * 6.283 + m / 720 * 6.283, a2 = m / 60 * 6.283
  c.strokeStyle = '#151515'; c.lineWidth = 1.4
  c.beginPath(); c.moveTo(206, 69); c.lineTo(206 + Math.sin(a1) * 5, 69 - Math.cos(a1) * 5); c.stroke()
  c.beginPath(); c.moveTo(206, 69); c.lineTo(206 + Math.sin(a2) * 8, 69 - Math.cos(a2) * 8); c.stroke()
  // 扉の小窓・揺れ
  if (shake) c.drawImage(B, 244 * k, 0, 76 * k, 200 * k, 244 + shake, 0, 76, 200)
  if (door) {
    c.save(); c.beginPath(); c.rect(258 + shake, 68, 38, 50); c.clip()
    c.fillStyle = '#050505'; c.fillRect(258 + shake, 68, 38, 50)
    if (door.type === 'FAKE_EMPLOYEE' && ok('g_emp_peek')) sprite(c, 'g_emp_peek', 277 + shake, 130, 70)
    else { c.fillStyle = door.type === 'WHITE_WOMAN' ? '#d9dbd6' : '#c9c6bf'; c.beginPath(); c.ellipse(277 + shake, 94, 10, 13, 0, 0, 7); c.fill(); c.fillStyle = '#000'; c.fillRect(271 + shake, 90, 4, 3); c.fillRect(280 + shake, 90, 4, 3) }
    c.fillStyle = 'rgba(20,30,30,.25)'; c.fillRect(258 + shake, 68, 38, 50); c.restore()
  }
  c.fillStyle = G.eq.office.on ? '#ff3a28' : '#2a6a3a'; c.beginPath(); c.arc(239 + shake, 109, 2.6, 0, 7); c.fill()
  if (G.eq.office.on) { c.fillStyle = 'rgba(255,60,40,.18)'; c.beginPath(); c.arc(239 + shake, 109, 9, 0, 7); c.fill() }
  if (ofx && !door) officeFx(c, ofx, t)
  if (!lit) { c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, 0, W, H); c.fillStyle = 'rgba(40,220,90,.5)'; c.fillRect(150, 10, 26, 8) }
}
// 監視室の画面で起きる事（見た目だけ。中身の状態は変えない）: 小窓を影が横切る・ノブが回る・照明がまたたく
const WIN = [258, 68, 38, 50], KNOB = [252, 137]
function officeFx(c, f, t) {
  const k = f.k
  if (f.kind === 'window') {
    c.save(); c.beginPath(); c.rect(...WIN); c.clip()
    const x = lerp(WIN[0] - 16, WIN[0] + WIN[2] + 16, k), y = WIN[1] + 20
    c.fillStyle = 'rgba(4,5,5,.9)'; c.beginPath(); c.ellipse(x, y, 9, 11, 0, 0, 7); c.fill()
    c.beginPath(); c.ellipse(x, y + 30, 19, 16, 0, 0, 7); c.fill(); c.restore()
  }
  if (f.kind === 'knob') {
    const a = Math.sin(Math.min(1, k * 1.6) * Math.PI) * 0.75 + (k > 0.6 ? Math.sin(k * 40) * 0.08 * (1 - k) : 0)
    c.save(); c.translate(KNOB[0], KNOB[1]); c.rotate(a)
    c.fillStyle = 'rgba(30,32,30,.55)'; c.fillRect(-2, -1, 14, 5)
    c.fillStyle = '#b7b3a4'; c.fillRect(-2, -2.5, 13, 3.6); c.fillStyle = '#6f6c62'; c.fillRect(-2, 0.6, 13, 1)
    c.beginPath(); c.arc(0, -0.7, 3, 0, 7); c.fillStyle = '#a9a596'; c.fill(); c.restore()
  }
  if (f.kind === 'lights') {
    const P = [0, 0.7, 0.15, 0.82, 0.05, 0.6, 0.3, 0], a = P[Math.min(P.length - 1, Math.floor(k * P.length))]
    if (a) { c.fillStyle = `rgba(0,0,0,${f.calm ? a * 0.45 : a})`; c.fillRect(0, 0, W, H) }
  }
}
function officeView(c, G, t, ofx) {
  if (ok('bg_office')) return officeImage(c, G, t, ofx)
  c.fillStyle = '#26282a'; c.fillRect(0, 0, W, H)
  const lit = G.power > 0
  c.fillStyle = lit ? '#3a3c3a' : '#141614'; c.fillRect(0, 0, W, 150)
  // 時計
  const { h, m } = clock(G.t)
  c.fillStyle = '#d8d6cc'; c.beginPath(); c.arc(60, 40, 16, 0, 7); c.fill(); c.strokeStyle = '#222'; c.lineWidth = 2
  c.beginPath(); c.moveTo(60, 40); c.lineTo(60 + Math.sin(h / 12 * 6.283 + m / 720 * 6.283) * 8, 40 - Math.cos(h / 12 * 6.283 + m / 720 * 6.283) * 8); c.stroke()
  c.beginPath(); c.moveTo(60, 40); c.lineTo(60 + Math.sin(m / 60 * 6.283) * 12, 40 - Math.cos(m / 60 * 6.283) * 12); c.stroke()
  // 扉
  const door = G.ghosts.find(g => g.loc === 5 && (g.st === 'ATTEMPTING_ENTRY' || g.st === 'BLOCKED'))
  const shake = door && door.st === 'ATTEMPTING_ENTRY' ? Math.sin(t * 40) * 1.5 : 0
  c.fillStyle = '#6a5d4c'; c.fillRect(214 + shake, 26, 84, 150)
  c.fillStyle = door ? '#0a0a0a' : '#1c1f22'; c.fillRect(234 + shake, 40, 42, 34)
  if (door) { c.fillStyle = door.type === 'FAKE_EMPLOYEE' ? '#2f6d3e' : door.type === 'WHITE_WOMAN' ? '#d9dbd6' : '#c9c6bf'; c.beginPath(); c.ellipse(255 + shake, 64, 10, 13, 0, 0, 7); c.fill(); c.fillStyle = '#000'; c.fillRect(249 + shake, 60, 4, 3); c.fillRect(258 + shake, 60, 4, 3) }
  const knob = door && door.st === 'ATTEMPTING_ENTRY' ? Math.sin(t * 9) * 0.6 : 0
  c.save(); c.translate(226 + shake, 104); c.rotate(knob); c.fillStyle = '#c8c2ae'; c.fillRect(-2, -2, 14, 4); c.restore()
  c.fillStyle = G.eq.office.on ? '#d23a2a' : '#2a6a3a'; c.fillRect(222 + shake, 84, 6, 6)
  // 机とモニター
  c.fillStyle = '#4a3f33'; c.fillRect(0, 160, W, 80)
  for (const [x, w] of [[20, 86], [112, 86]]) { c.fillStyle = '#111'; c.fillRect(x, 92, w, 64); c.fillStyle = lit ? '#25302a' : '#050505'; c.fillRect(x + 4, 96, w - 8, 52); if (lit) { c.globalAlpha = 0.5; c.drawImage(noise[(t * 20 | 0) % 4], x + 4, 96, w - 8, 52); c.globalAlpha = 1 } }
  c.fillStyle = '#1a1a1a'; c.fillRect(176, 132, 4, 34); c.beginPath(); c.ellipse(178, 128, 6, 8, 0, 0, 7); c.fill()
  c.fillStyle = '#d6cfb0'; c.fillRect(196, 150, 14, 12)
  if (!lit) { c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, 0, W, H); c.fillStyle = 'rgba(40,220,90,.5)'; c.fillRect(150, 10, 26, 8) }
}

// ---------- カメラごとの人と幽霊 ----------
function custPos(G, c, t) {
  if (G.t < c.t0) return null
  const k = (G.t - c.t0) / Math.max(0.1, c.dur), sd = c.seed * 10
  if (c.loc === 1) {
    const a = c.phase === 'in' ? k : 1 - k
    return { cam: 1, x: lerp(30 + c.x * 60, 268, a), y: lerp(236, 112, a), s: lerp(1.0, 0.25, a), walk: G.t * 7 + sd, back: c.phase === 'in' }
  }
  if (c.loc === 2) {
    if (c.phase === 'door') return c.wait > 0 && G.eq.door.on ? { cam: 2, x: 150 + c.x * 20, y: 126, s: 0.5, walk: null, outside: true } : { cam: 2, x: lerp(150 + c.x * 20, 120 + c.x * 80, k), y: lerp(126, 250, k), s: lerp(0.5, 1.3, k), walk: G.t * 7 + sd }
    return { cam: 2, x: lerp(120 + c.x * 80, 160, k), y: lerp(250, 126, k), s: lerp(1.3, 0.5, k), walk: G.t * 7 + sd, back: true }
  }
  if (c.loc === 3) {
    const d = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(G.t * 0.06 * (1 + c.seed) + sd)), lane = c.x + 0.12 * Math.sin(G.t * 0.09 + sd * 3)
    const moving = Math.abs(Math.cos(G.t * 0.06 * (1 + c.seed) + sd)) > 0.35
    return { cam: 3, ...floorXY(d, lane), walk: moving ? G.t * 6 + sd : null, back: Math.cos(G.t * 0.06 * (1 + c.seed) + sd) < 0 }
  }
  return null
}
const X5 = () => ok('bg_cam5') ? 182 : 214
const floorXY = (d, lane) => ({ x: 160 + (lane - 0.5) * (50 + d * 210), y: 96 + d * 140, s: 0.32 + d * 0.85 })

function drawCam(c, G, cam, t) {
  const lightsOff = G.eq.lights.on && G.eq.lights.area === cam
  c.drawImage(bg(cam, lightsOff), 0, 0)
  const items = []
  const A = G.anomalyNow, an = A && A.cam === cam ? A : null
  // 客
  for (const cu of G.customers) {
    const p = custPos(G, cu, t); if (!p || p.cam !== cam) continue
    const rx = cu.react && G.t - cu.react.t < 2.2 ? cu.react.kind : null
    const all = an && an.id === 'A09'
    items.push({ y: p.y, f: () => person(c, p.x, p.y, p.s, { look: LOOK[cu.kind], walk: rx === 'freeze' ? null : p.walk, facing: all ? null : p.back && rx !== 'look' ? 'back' : null, wave: rx === 'wave', headDx: rx === 'around' ? Math.sin(G.t * 8) * 0.3 : 0, stare: all, alpha: lightsOff ? 0.35 : 1 }) })
  }
  // 入口のドア（2）
  if (cam === 2) {
    let open = 0
    for (const cu of G.customers) if (cu.loc === 2 && !(cu.phase === 'door' && G.eq.door.on)) open = Math.max(open, 1 - Math.abs((G.t - cu.t0) / cu.dur - 0.5) * 1.4)
    const ww = G.ghosts.find(g => g.type === 'WHITE_WOMAN' && g.loc === 2)
    if (ww && ww.st === 'ATTEMPTING_ENTRY' && !G.eq.door.on) open = Math.max(open, 0.12 + 0.1 * Math.sin(t * 17))
    if (an && an.id === 'A03') open = Math.max(open, Math.sin(prog(G, { t0: an.at, dur: an.dur }) * Math.PI))
    open = Math.max(0, Math.min(1, open))
    const IM = ok('bg_cam2'), gy = IM ? 126 : 166, gs = IM ? 0.5 : 0.88
    items.push({ y: gy, f: () => {
      if (!IM) { c.fillStyle = 'rgba(16,24,30,.92)'; c.fillRect(104, 54, 112, 112) }
      if (!IM) { const g = c.createRadialGradient(130, 150, 2, 130, 150, 50); g.addColorStop(0, 'rgba(255,170,80,.25)'); g.addColorStop(1, 'rgba(255,170,80,0)'); c.fillStyle = g; c.fillRect(104, 54, 112, 112) }
      if (ww && ww.st !== 'RETREATING') whiteWoman(c, 160, gy, gs, ww.st !== 'APPROACHING', Math.sin(t * 1.3), t)
      if (ww && ww.st === 'RETREATING') { c.globalAlpha = 1 - prog(G, ww); whiteWoman(c, 160, gy - prog(G, ww) * 6, gs - prog(G, ww) * 0.2, true, 0, t); c.globalAlpha = 1 }
      for (const cu of G.customers) { const p = custPos(G, cu, t); if (p && p.cam === 2 && p.outside) person(c, p.x, p.y, p.s, { look: LOOK[cu.kind], walk: null, alpha: IM ? 0.85 : 1 }) }
      if (IM) {
        if (open > 0.02) { c.fillStyle = 'rgba(255,190,110,' + (0.16 * open) + ')'; c.fillRect(74, 48, 172, 80) }
        c.fillStyle = G.eq.door.on ? '#e03222' : '#2b3a2e'; c.beginPath(); c.arc(161, 30, 3, 0, 7); c.fill()
        if (G.eq.door.on) { c.fillStyle = 'rgba(224,50,34,.10)'; c.fillRect(74, 48, 172, 80) }
      } else {
        const pw2 = 56 * open
        c.fillStyle = 'rgba(170,200,210,.18)'; c.fillRect(104 - pw2, 54, 56, 112); c.fillRect(160 + pw2, 54, 56, 112)
        c.strokeStyle = '#3a3e3a'; c.lineWidth = 3; c.strokeRect(104 - pw2, 54, 56, 112); c.strokeRect(160 + pw2, 54, 56, 112)
        c.fillStyle = G.eq.door.on ? '#e03222' : '#2b3a2e'; c.fillRect(150, 40, 20, 7)
      }
    } })
  }
  // 幽霊
  for (const g of G.ghosts) {
    if (g.type === 'WHITE_WOMAN' && g.loc === cam && cam !== 2) {
      const k = prog(G, g)
      if (cam === 1) { const x = g.st === 'OBSERVING' ? 118 : lerp(118, 262, k), y = g.st === 'OBSERVING' ? 176 : lerp(176, 112, k), s = g.st === 'OBSERVING' ? 0.7 : lerp(0.7, 0.26, k); items.push({ y, f: () => whiteWoman(c, x, y, s, false, g.st === 'APPROACHING' ? Math.sin(t * 2.3) * 2 : Math.sin(t * 0.4), t) }) }
      if (cam === 3) { const p = floorXY(lerp(0.05, 0.9, k), 0.45); items.push({ y: p.y, f: () => whiteWoman(c, p.x, p.y, p.s * 0.95, true, Math.sin(t * 2), t) }) }
      if (cam === 5) items.push({ y: 200, f: () => whiteWoman(c, lerp(160, X5(), g.st === 'OFFICE_APPROACH' ? k : 1), lerp(120, 206, g.st === 'OFFICE_APPROACH' ? k : 1), lerp(0.4, 1.05, g.st === 'OFFICE_APPROACH' ? k : 1), true, 0, t) })
    }
    if (g.type === 'FACELESS_MAN' && g.loc === cam && g.st !== 'RETREATING') {
      if (cam === 3) { const d = [0.06, 0.42, 0.78][Math.min(2, g.stage)], p = floorXY(d, g.x ?? 0.4); items.push({ y: p.y, f: () => faceless(c, p.x, p.y, p.s * 0.9, t) }) }
      if (cam === 5) { const k = g.st === 'OFFICE_APPROACH' ? 0.35 : 1; items.push({ y: 200, f: () => faceless(c, lerp(160, X5() - 2, k), lerp(124, 206, k), lerp(0.4, 1.0, k), t) }) }
    }
    if (g.type === 'FAKE_CUSTOMER' && g.loc === cam && g.st !== 'RETREATING') {
      const L = LOOK[g.kind]
      if (cam === 2) { const k = prog(G, g), y0 = ok('bg_cam2') ? 126 : 168, s0 = ok('bg_cam2') ? 0.5 : 0.78; items.push({ y: lerp(y0, 240, k), f: () => person(c, 150, lerp(y0, 240, k), lerp(s0, 1.2, k), { look: L, walk: G.t * 7 }) }) }
      if (cam === 3) {
        let d = 0.55, lane = g.x, walk = null, reach = 0
        if (g.tell === 'pace') { const ph = (G.t % 8) / 8; lane = 0.25 + 0.5 * (ph < 0.5 ? ph * 2 : 2 - ph * 2); walk = G.t * 6; d = 0.5 }
        if (g.tell === 'sameItem') reach = (G.t % 2.4) < 1.2 ? (G.t % 1.2) / 1.2 : 0
        let o = { look: L, walk, reach, facing: g.tell === 'still' ? 'back' : null }
        if (g.revealed) {
          const since = G.t - g.t0, r = g.reaction
          o = { look: L, walk: null, stare: r !== 'neck' || since > 0.8, headRot: r === 'neck' ? Math.min(3.14, since * 4) : 0 }
          if (r === 'rush') d = lerp(0.55, 1.15, since / 1.5)
          if (r === 'freeze') o.headDx = Math.sin(t * 50) * 0.03
        }
        const p = floorXY(d, lane); const a = G.eq.lights.on && G.eq.lights.area === 3 ? 0.35 : 1
        items.push({ y: p.y, f: () => person(c, p.x, p.y, p.s, { ...o, alpha: a }) })
      }
      if (cam === 5) items.push({ y: 200, f: () => person(c, X5(), 206, 1.0, { look: L, stare: g.revealed }) })
    }
    if (g.type === 'WAREHOUSE_SHADOW' && cam === 4 && g.loc === 4 && g.st !== 'WARNING') {
      const d = [0.15, 0.5, 0.85][Math.min(2, g.stage)], a = g.st === 'RETREATING' ? 1 - prog(G, g) : 0.95
      const x = [150, 92, 180][Math.min(2, g.stage)], y = 128 + d * 100
      items.push({ y, f: () => shadowFig(c, x, y, 0.45 + d * 0.9, a) })
    }
    if (g.type === 'WAREHOUSE_SHADOW' && cam === 5 && g.loc === 5) items.push({ y: 200, f: () => shadowFig(c, X5(), 208, 1.0, 0.95) })
    if (g.type === 'FAKE_EMPLOYEE' && cam === 5 && g.st !== 'WARNING' && g.st !== 'RETREATING') items.push({ y: 200, f: () => person(c, X5(), 208, 1.02, { look: LOOK.employee, facing: 'back', headDx: g.st === 'ATTEMPTING_ENTRY' ? Math.sin(t * 3) * 0.05 : 0 }) })
  }
  // 特殊怪奇現象（描く物だけ）
  if (an) anomalyDraw(c, G, an, cam, t)
  items.sort((a, b) => a.y - b.y).forEach(i => i.f())
  // 倉庫のちらつき
  if (cam === 4) {
    const sh = G.ghosts.find(g => g.type === 'WAREHOUSE_SHADOW' && g.st === 'WARNING')
    if ((sh || (an && an.id === 'A04')) && Math.sin(t * 31) * Math.sin(t * 7) > 0.2) { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, 0, W, H) }
    if (lightsOff) { c.fillStyle = 'rgba(0,10,4,.82)'; c.fillRect(0, 0, W, H) }
  }
}

function anomalyDraw(c, G, a, cam, t) {
  const k = Math.max(0, Math.min(1, (G.t - a.at) / a.dur))
  if (a.id === 'A01') { const x = lerp(60, 230, k), y = 170; c.strokeStyle = '#9aa0a0'; c.lineWidth = 2; c.strokeRect(x, y, 34, 22); c.beginPath(); c.moveTo(x + 34, y); c.lineTo(x + 44, y - 12); c.stroke(); c.fillStyle = '#222'; c.fillRect(x + 4, y + 24, 5, 5); c.fillRect(x + 26, y + 24, 5, 5) }
  if (a.id === 'A02') { c.fillStyle = '#e8b830'; c.fillRect(70 + k * 6, 120 + Math.min(1, k * 3) * 90, 8, 10); c.fillStyle = '#c43c32'; c.fillRect(250, 140 + Math.min(1, k * 2.5) * 80, 9, 9) }
  if (a.id === 'A04' && k > 0.4) { c.fillStyle = '#9a7445'; c.fillRect(150 + k * 30, 160, 40, 30); c.fillStyle = '#7a5a33'; c.fillRect(166 + k * 30, 160, 5, 30) }
  if (a.id === 'A06') { c.fillStyle = 'rgba(10,10,10,.55)'; c.beginPath(); c.ellipse(170, 60, 5, 7, 0, 0, 7); c.fill(); c.fillRect(166, 66, 9, 22) }
  if (a.id === 'A11') { c.fillStyle = '#e8e6dc'; c.fillRect(150, 200, 18, 8); c.fillStyle = '#2f6d3e'; c.fillRect(150, 200, 18, 2) }
  if (a.id === 'A14') { person(c, 160, 236, 1.5, { look: LOOK.employee, facing: 'back', alpha: 0.85 }) }
}

// 魚眼・ノイズ・走査線・周辺減光（sc に描いた物を cv へ）
function post(noiseA, t) {
  // 魚眼: 横に細切れにして中央をふくらませる
  cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H)
  const N = 24
  for (let i = 0; i < N; i++) { const y0 = i * H / N, v = (i + 0.5) / N - 0.5, sw = W * (1 + 0.06 * (1 - v * v * 4)); cx.drawImage(sc, 0, y0, W, H / N, (W - sw) / 2, y0, sw, H / N + 0.5) }
  // ノイズ・走査線・周辺減光
  cx.globalAlpha = Math.min(1, noiseA); cx.drawImage(noise[(t * 24 | 0) % 4], 0, 0, W, H); cx.globalAlpha = 1
  cx.fillStyle = 'rgba(0,0,0,.18)'; for (let y = (t * 30 | 0) % 3; y < H; y += 3) cx.fillRect(0, y, W, 1)
  const vg = cx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.7)'); cx.fillStyle = vg; cx.fillRect(0, 0, W, H)
}

// ---------- 1コマ ----------
export function render(G, t, opts = {}) {
  if (!cx) return
  const view = G.view.mode === 'office' ? 'o' : 'c' + G.view.cam
  if (view !== lastView) { switchAt = t; lastView = view }
  const c = sx
  const cam = G.view.mode === 'cam' ? G.view.cam : 0
  const cw = G.ghosts.find(g => g.type === 'CAMERA_WOMAN' && g.st !== 'RETREATING')
  let noiseA = 0.06
  if (!G.power) { officeView(c, G, t, opts.ofx) }
  else if (cam === 0) officeView(c, G, t, opts.ofx)
  else if (G.t < G.camBroken[cam]) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); noiseA = 0.9 }
  else if (cam === 6) { c.fillStyle = '#0b0c0c'; c.fillRect(0, 0, W, H); person(c, 160, 230, 1.6, { look: LOOK.employee, facing: 'back', alpha: 0.9 }); noiseA = 0.35 }
  else drawCam(c, G, cam, t)
  // カメラの中の女
  if (cw && cam && (cw.cam === cam || cw.st === 'FINAL') && G.power) {
    if (cw.st === 'WARNING') noiseA = 0.2 + prog(G, cw) * 0.3
    else {
      const since = G.t - cw.t0
      const k = cw.st === 'FINAL' ? 1 : since < 2.5 ? 0.08 : since < 2.7 ? 1 : 0.55 + 0.1 * Math.sin(t * 3)
      if (since >= 2.5 && scareAt < cw.t0) { scareAt = cw.t0; opts.onScare && opts.onScare() }
      if (!(cw.st === 'STARING' && since < 2.5 && Math.sin(t * 60) > 0.7)) bigFace(c, k, t)
      noiseA = 0.2
    }
  }
  if (cam && G.ghosts.some(g => g.loc === cam && (g.st === 'ATTEMPTING_ENTRY' || g.st === 'BLOCKED'))) noiseA += 0.08
  // 切り替えの砂嵐は短く（仕様20）
  if (t - switchAt < 0.12) noiseA = 1
  post(noiseA, t)
  // 画面の文字（カメラの表示）
  if (cam && G.power) {
    cx.font = '10px ui-monospace,Menlo,monospace'; cx.fillStyle = 'rgba(230,240,230,.85)'
    cx.fillText('CAM0' + cam + ' ' + (opts.camName ? opts.camName(cam) : ''), 8, 14)
    let tt = G.t; if (G.anomalyNow && G.anomalyNow.id === 'A07') tt = G.anomalyNow.at - (G.t - G.anomalyNow.at) * 2
    const { h, m } = clock(Math.max(0, tt)); cx.fillText(`AM ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, 8, H - 8)
    if ((t * 2 | 0) % 2) { cx.fillStyle = '#d33'; cx.beginPath(); cx.arc(W - 40, 10, 3, 0, 7); cx.fill() }
    cx.fillStyle = 'rgba(230,240,230,.85)'; cx.fillText('REC', W - 33, 14)
    if (G.t < G.camBroken[cam]) { cx.fillStyle = '#e8e8e8'; cx.font = 'bold 14px ui-monospace,Menlo,monospace'; cx.fillText(opts.broken || 'FAULT', W / 2 - 24, H / 2) }
  }
  // 死んだ時に見せる最後の幽霊の映像を取っておく
  const vis = G.stats.lastSeenGhost && G.ghosts.some(g => g.seenAt && G.t - g.seenAt < 0.1)
  if (vis && t - lastGhostAt > 0.5) { lastGhost.getContext('2d').drawImage(cv, 0, 0); lastGhostAt = t }
}

// ---------- やられる瞬間（2026-12-19 本人「全部やって」）----------
// 監視室の扉が開く → その幽霊が戸口に立つ → 一気に画面いっぱいに迫る（叫び）→ 砂嵐 → 暗転。長さ DEATH_LEN 秒。
// 中身（core.js）は見ない。G.ended と経過時間だけで描く。顔の位置は寄りの絵（img/d_*.webp）の中の割合
const DEATH = {
  WHITE_WOMAN: { body: 'g_white_up', face: 'd_white_up', fx: 0.5, fy: 0.32, fw: 0.2, open: 0.26, lunge: 1.25, sr: 0.82 },   // 扉の隙間から
  FACELESS_MAN: { body: 'g_faceless', face: 'd_faceless', fx: 0.47, fy: 0.22, fw: 0.26, open: 1, lunge: 1.4, sr: 0.5, still: true },   // 真正面に動かず立つ
  FAKE_CUSTOMER: { body: 'g_fake_neck', face: 'd_fake_neck', fx: 0.5, fy: 0.3, fw: 0.17, open: 1, lunge: 0.9, sr: 0.7, twist: true },   // 首を180度回したまま走り込む
  WAREHOUSE_SHADOW: { body: 'g_shadow', face: 'd_shadow', fx: 0.5, fy: 0.2, fw: 0.3, open: 0, lunge: 1.3, sr: 0.58, dark: true },   // 照明が落ち、暗がりから
  FAKE_EMPLOYEE: { body: 'd_emp_peek', face: 'd_emp_peek', fx: 0.5, fy: 0.43, fw: 0.25, open: 1, lunge: 1.3, sr: 0.9, window: true },   // 小窓で笑ってから扉を開ける
  CAMERA_WOMAN: { face: 'g_cam_face', fx: 0.5, fy: 0.5, fw: 0.62, open: 0, lunge: 1.15, sr: 0.78, monitor: true },   // モニターの中から
}
export const DEATH_LEN = 2.6
export const deathSpec = type => DEATH[type] || DEATH.WHITE_WOMAN
const DX0 = 243, DX1 = 311, DY0 = 36, DY1 = 227, DW = DX1 - DX0
const ease = k => k * k * (3 - 2 * k), cl = k => Math.max(0, Math.min(1, k))
// d: { type, te: 始まってからの秒（聞かれた時は負の間が前置き）, calm: 動きを減らす設定 }
export function renderDeath(G, t, d) {
  if (!cx) return
  const S = deathSpec(d.type), c = sx, te = d.te, calm = !!d.calm
  const jit = (n, a) => calm ? 0 : (hash(Math.floor(t * 30) + n) - 0.5) * a
  let noiseA = 0.1
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H)
  if (te >= 2.4 || !ok('bg_office')) { post(te >= 2.4 ? 0.15 : 1, t); return }
  if (te < 0) {   // 聞かれた: 暗い監視室で、扉の外から自分の声
    c.drawImage(IMG.bg_office, 0, 0, W, H); c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(0, 0, W, H); post(0.18, t); return
  }
  const L = S.lunge, lk = cl((te - L) / 0.2)
  if (te < L) {
    // ---- 扉が開く・戸口に立つ ----
    const B = IMG.bg_office, kk = B.naturalWidth / W
    c.drawImage(B, 0, 0, W, H)
    const ot = S.window ? te - 0.6 : te, op = S.open * ease(cl(ot / 0.5)), ak = cl((te - 0.5) / Math.max(0.2, L - 0.5))
    if (S.monitor) {   // モニターに顔
      for (const [x, y, w, h] of [[22, 122, 62, 54], [102, 130, 46, 40]]) {
        c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = '#000'; c.fillRect(x, y, w, h)
        const F = IMG.g_cam_face, z = lerp(0.9, 1.6, te / L), fw = w * z, fh = fw * F.naturalHeight / F.naturalWidth
        if (calm || hash(Math.floor(t * 18) + x) > 0.25) { c.globalAlpha = 0.85; c.drawImage(F, x + (w - fw) / 2 + jit(1, 2), y + (h - fh) * 0.45, fw, fh) }
        c.globalAlpha = 0.45; c.drawImage(noise[(t * 20 | 0) % 4], x, y, w, h); c.restore()
      }
      if (te > 0.6) { c.globalAlpha = 0.12 * ak; const F = IMG.g_cam_face; c.drawImage(F, 40, -30, 240, 240 * F.naturalHeight / F.naturalWidth); c.globalAlpha = 1 }
    } else {
      for (const [x, y, w, h] of [[22, 122, 62, 54], [102, 130, 46, 40]]) { c.globalAlpha = 0.55; c.drawImage(noise[(t * 20 | 0) % 4], x, y, w, h); c.globalAlpha = 1 }
    }
    if (S.window && te < 0.75) {   // 小窓で笑う
      c.save(); c.beginPath(); c.rect(...WIN); c.clip(); c.fillStyle = '#050505'; c.fillRect(...WIN)
      const F = IMG.d_emp_peek; if (F && F.naturalWidth) { const fw = 64, fh = fw * F.naturalHeight / F.naturalWidth; c.drawImage(F, WIN[0] + WIN[2] / 2 - fw / 2 + jit(2, 1.5), WIN[1] + 24 - fh * 0.43, fw, fh) }
      c.restore()
    }
    if (op > 0.005) {
      const gap = DW * op * 0.86, pw = DW - gap
      const cg = c.createLinearGradient(0, DY0, 0, DY1); cg.addColorStop(0, '#0a0d0d'); cg.addColorStop(0.75, '#171c1b'); cg.addColorStop(1, '#050606')
      c.fillStyle = cg; c.fillRect(DX0, DY0, DW, DY1 - DY0)
      // 戸口の人
      c.save(); c.beginPath(); c.rect(DX0, DY0, gap, DY1 - DY0); c.clip()
      const gx = S.open < 0.5 ? DX0 + gap * 0.62 : DX0 + gap / 2 + jit(3, S.still ? 0 : 1.2)
      if (S.body === 'd_emp_peek' && ok('d_emp_peek')) { const F = IMG.d_emp_peek, fw = lerp(84, 110, ak), fh = fw * F.naturalHeight / F.naturalWidth, y0 = DY0 + 52 - fh * 0.43, yb = y0 + fh; c.drawImage(F, gx - fw / 2, y0, fw, fh); const fg = c.createLinearGradient(0, yb - fh * 0.35, 0, yb); fg.addColorStop(0, 'rgba(12,15,15,0)'); fg.addColorStop(1, 'rgba(12,15,15,1)'); c.fillStyle = fg; c.fillRect(DX0, yb - fh * 0.35, DW, fh * 0.35); c.fillStyle = '#0c0f0f'; c.fillRect(DX0, yb - 0.5, DW, DY1 - yb + 1) }
      else if (S.body && ok(S.body)) { const I = IMG[S.body], h = lerp(172, 210, S.still ? ak * 0.6 : ak), w = h * I.naturalWidth / I.naturalHeight; c.globalAlpha = cl(op * 3); c.drawImage(I, gx - w / 2, DY1 + lerp(0, 22, ak) - h, w, h); c.globalAlpha = 1 }
      c.restore()
      // 扉の板（右の蝶番で内へ開く）
      c.drawImage(B, DX0 * kk, DY0 * kk, DW * kk, (DY1 - DY0) * kk, DX1 - pw, DY0, pw, DY1 - DY0)
      c.fillStyle = `rgba(0,0,0,${0.35 * op})`; c.fillRect(DX1 - pw, DY0, pw, DY1 - DY0)
    }
    if (S.dark) {   // 照明が落ちる → 暗がりから影が立ち上がる
      const off = te < 0.18 ? (hash(Math.floor(t * 40)) > 0.5 ? 0.3 : 0.85) : 0.9
      c.fillStyle = `rgba(0,0,0,${calm ? 0.9 : off})`; c.fillRect(0, 0, W, H)
      if (te > 0.45 && ok('g_shadow')) {
        const g = c.createRadialGradient(160, 120, 10, 160, 120, 130); g.addColorStop(0, 'rgba(110,126,124,.7)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H)
        const I = IMG.g_shadow, h = lerp(120, 240, ak), w = h * I.naturalWidth / I.naturalHeight; c.globalAlpha = cl((te - 0.45) / 0.4); c.drawImage(I, 160 - w / 2, 235 - h + lerp(0, 40, ak), w, h); c.globalAlpha = 1
      }
    } else {   // 照明がまたたく
      const fl = calm ? 0.25 * cl(te / 0.6) : (hash(Math.floor(t * 14)) > 0.7 ? 0.55 : 0.12) * (S.still ? 0.4 : 1)
      c.fillStyle = `rgba(0,0,0,${fl})`; c.fillRect(0, 0, W, H)
    }
    noiseA = 0.08 + 0.1 * ak
  } else {
    // ---- 迫る ----
    const F = IMG[S.face]
    c.fillStyle = S.dark ? '#000' : '#050606'; c.fillRect(0, 0, W, H)
    if (S.dark) { const g = c.createRadialGradient(160, 120, 10, 160, 120, 170); g.addColorStop(0, 'rgba(165,178,174,.95)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H) }
    if (F && F.naturalWidth) {
      const grow = te < L + 0.2 ? lerp(0.55, 1, ease(lk)) : 1 + (te - L - 0.2) * 0.12
      const fwT = (S.monitor ? 175 : S.dark ? 105 : S.still ? 128 : 150) * grow, sc2 = fwT / (S.fw * F.naturalWidth), dw = F.naturalWidth * sc2, dh = F.naturalHeight * sc2
      const sh = te < L + 0.6 ? 7 : 3
      c.save(); c.translate(160 + jit(4, sh), (S.monitor ? 118 : 108) + jit(5, sh)); if (S.twist) c.rotate(0.5 + (calm ? 0 : (hash(Math.floor(t * 9)) - 0.5) * 0.22))
      c.drawImage(F, -S.fx * dw, -S.fy * dh, dw, dh)
      if (S.dark) { c.fillStyle = 'rgba(205,214,208,.85)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * fwT * 0.16, -fwT * 0.02, fwT * 0.045, fwT * 0.02, 0, 0, 7); c.fill() } }
      c.restore()
      c.fillStyle = 'rgba(10,30,28,.18)'; c.fillRect(0, 0, W, H)
    }
    if (!calm && hash(Math.floor(t * 22)) > 0.78) { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, 0, W, H) }
    if (!calm) for (let i = 0; i < 3; i++) { const y = Math.floor(hash(Math.floor(t * 24) + i * 7) * H), h = 3 + Math.floor(hash(i + Math.floor(t * 24)) * 9); c.drawImage(c.canvas, 0, y, W, h, jit(6 + i, 22), y, W, h) }
    noiseA = te < L + 0.06 ? 0.9 : te >= 2.05 ? 0.35 + (te - 2.05) / 0.35 * 0.65 : 0.22
    if (te >= 2.05) { c.fillStyle = `rgba(0,0,0,${cl((te - 2.05) / 0.35) * 0.7})`; c.fillRect(0, 0, W, H) }
  }
  post(noiseA, t)
}
