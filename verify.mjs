import './mute-auto.mjs'
// 深夜スーパーの検証。node verify.mjs   （結果は shots/ と verify-last.txt）
import { MUTE_LAUNCH, muteContext } from './mute.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
const ROOT = import.meta.dirname
mkdirSync(ROOT + '/shots', { recursive: true })
const PORT = +process.env.VPORT || 5781
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 500))
const URL0 = `http://localhost:${PORT}/`
let pass = 0, fail = 0; const results = []
async function t(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error('false'); pass++; results.push(`ok   ${name}${r && r !== true ? '  ' + JSON.stringify(r) : ''}`) }
  catch (e) { fail++; results.push(`FAIL ${name}  ${String(e.message).split('\n')[0]}`) }
  console.log(results[results.length - 1])
}
const expect = (c, msg) => { if (!c) throw new Error(msg) }
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const want = k => !ONLY || ONLY.includes(k)

async function open(browser, opts = {}, q = '', init) {
  const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: 390, height: 844 }, ...opts })
  await muteContext(ctx)
  if (init) await ctx.addInitScript(init)
  const p = await ctx.newPage(); p.errs = []
  p.on('pageerror', e => p.errs.push('pageerror ' + e.message))
  p.on('console', m => { if (m.type() === 'error') p.errs.push('console ' + m.text()) })
  p.on('requestfailed', r => p.errs.push('reqfail ' + r.url()))
  p.on('request', r => { const u = r.url(); if (!u.startsWith(URL0) && !u.startsWith('data:') && !u.startsWith('blob:')) p.errs.push('external ' + u) })
  await p.goto(URL0 + q); await p.waitForFunction(() => window.__msReady, null, { timeout: 15000 })
  return p
}
const fit = p => p.evaluate(() => {
  const H = innerHeight, W = innerWidth, de = document.documentElement, over = []
  if (de.scrollHeight > H + 1) over.push('pageH:' + de.scrollHeight); if (de.scrollWidth > W + 1) over.push('pageW:' + de.scrollWidth)
  for (const el of document.querySelectorAll('main:not([hidden]) button,main:not([hidden]) canvas')) { if (!el.offsetParent || el.closest('[hidden]')) continue; const r = el.getBoundingClientRect(); if (r.bottom > H + 1 || r.top < -1 || r.right > W + 1 || r.left < -1) over.push((el.id || el.className) + ':' + Math.round(r.top) + '-' + Math.round(r.bottom)) }
  const txt = []; for (const b of document.querySelectorAll('main:not([hidden]) button')) { if (!b.offsetParent) continue; if (b.scrollWidth > b.clientWidth + 2) txt.push(b.id + ':' + b.scrollWidth + '>' + b.clientWidth); for (const s of b.querySelectorAll('small,b')) if (s.scrollWidth > b.clientWidth + 2) txt.push(b.id + '/' + s.tagName + ':' + s.scrollWidth + '>' + b.clientWidth) }
  return { H, over: over.slice(0, 6), txt: txt.slice(0, 6) }
})
async function toPlay(p, mic = 'no') {
  await p.click('#bStart'); await p.waitForSelector('#vNotice:not([hidden])')
  for (let i = 0; i < 3; i++) await p.click('#bNoticeNext')   // 貼り紙は2件ずつ3ページ
  await p.waitForSelector('#vMic:not([hidden])')
  await p.click(mic === 'no' ? '#bMicNo' : '#bMicYes')
}
const SIZES = [['390x844', 390, 844, true], ['375x553', 375, 553, true], ['pc1280x800', 1280, 800, false]]

const engines = [['chromium', chromium], ['webkit', webkit]]
for (const [en, E] of engines) {
  const browser = await E.launch(MUTE_LAUNCH)
  if (want('screens')) for (const [nm, w, h, mob] of SIZES) {
    await t(`${en} ${nm} 全画面が一画面に収まる・エラー0`, async () => {
      const p = await open(browser, { viewport: { width: w, height: h }, isMobile: mob && en === 'chromium', hasTouch: mob }, '?seed=11')
      const bad = []
      const chk = async tag => { const f = await fit(p); if (f.over.length || f.txt.length) bad.push(tag + JSON.stringify(f)) }
      await chk('title'); await p.screenshot({ path: `shots/${en}-${nm}-1title.png` })
      await p.click('#bStart'); await p.waitForSelector('#vNotice:not([hidden])')
      const pages = []
      for (let i = 1; i <= 3; i++) { await p.waitForTimeout(320); await chk('notice' + i); pages.push(await p.evaluate(() => [document.getElementById('nPg').textContent, document.querySelectorAll('#nL li').length, document.getElementById('bNoticeNext').textContent.trim()])); await p.screenshot({ path: `shots/${en}-${nm}-2notice${i}.png` }); await p.click('#bNoticeNext') }
      if (JSON.stringify(pages.map(x => [x[0], x[1]])) !== '[["1/3",2],["2/3",2],["3/3",2]]') bad.push('pages ' + JSON.stringify(pages))
      await chk('mic'); await p.screenshot({ path: `shots/${en}-${nm}-3mic.png` })
      await p.click('#bMicNo'); await p.waitForSelector('#vPlay:not([hidden])'); await p.waitForTimeout(300)
      for (const cam of [1, 2, 3, 4, 5]) { await p.click(`#c${cam}`); await p.waitForTimeout(150) }
      await chk('play')
      await p.evaluate(() => { ms.dbg.step(150); ms.dbg.spawn('FACELESS_MAN') }); await p.click('#c3'); await p.waitForTimeout(250)
      await p.screenshot({ path: `shots/${en}-${nm}-4play.png` })
      await p.evaluate(() => { ms.input({ type: 'door' }); ms.dbg.spawn('WHITE_WOMAN') }); await p.click('#c2'); await p.waitForTimeout(150); await chk('play2')
      await p.click('#bMan'); await chk('manual'); await p.screenshot({ path: `shots/${en}-${nm}-5manual.png` }); await p.click('#sManual [data-close]')
      await p.evaluate(() => { ms.G.complaints = 4; ms.dbg.spawn('FAKE_EMPLOYEE') }); await p.evaluate(() => ms.dbg.step(30))
      await p.waitForSelector('#vEnd:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(300); await chk('end'); await p.screenshot({ path: `shots/${en}-${nm}-6end.png` })
      await p.click('#bBook2'); await chk('book'); await p.click('#sBook [data-close]')
      expect(!bad.length, bad.join(' | ')); expect(!p.errs.length, p.errs.slice(0, 3).join(' | '))
      await p.context().close(); return true
    })
  }
  if (want('lang')) await t(`${en} 英語でも収まる`, async () => {
    const p = await open(browser, { viewport: { width: 375, height: 553 } }, '?lang=en&seed=3')
    const f0 = await fit(p); await toPlay(p); await p.waitForSelector('#vPlay:not([hidden])'); await p.click('#c3'); await p.click('#c4')
    const f1 = await fit(p); await p.screenshot({ path: `shots/${en}-en-play.png` })
    expect(!f0.over.length && !f0.txt.length && !f1.over.length && !f1.txt.length, JSON.stringify([f0, f1])); expect(!p.errs.length, p.errs.join('|')); await p.context().close(); return true
  })
  if (want('deny')) await t(`${en} マイクを拒否しても遊べる`, async () => {
    const p = await open(browser, {}, '?seed=5', () => { navigator.mediaDevices && (navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'))) })
    await toPlay(p, 'yes'); await p.waitForSelector('#vPlay:not([hidden])', { timeout: 5000 })
    const st = await p.evaluate(() => ({ mic: ms.G.mic, txt: document.getElementById('hMic').textContent }))
    expect(st.mic === false, 'mic should be off'); expect(!p.errs.length, p.errs.join('|')); await p.context().close(); return st
  })
  if (want('bot')) await t(`${en} 正しい bot で朝まで（画面の操作の口から）・結果が1回だけ`, async () => {
    const p = await open(browser, {}, '?seed=21')
    await toPlay(p); await p.waitForSelector('#vPlay:not([hidden])')
    await p.evaluate(() => { ms.dbg.bot('correct'); ms.dbg.speed(12) })
    await p.waitForSelector('#vEnd:not([hidden])', { timeout: 90000 })
    const r = await p.evaluate(() => ({ end: ms.G.ended, head: document.getElementById('eHead').textContent, plays: ms.save().plays, clears: ms.save().clears, ach: Object.keys(ms.save().ach), vis: [...document.querySelectorAll('main')].filter(m => !m.hidden).length }))
    await p.screenshot({ path: `shots/${en}-bot-end.png` })
    expect(r.end.kind === 'win', JSON.stringify(r.end)); expect(r.vis === 1, 'views ' + r.vis); expect(!p.errs.length, p.errs.join('|'))
    // もう一回: 読み込みを挟まない・前の夜の状態を持ち越さない
    await p.click('#bRetry'); await p.waitForSelector('#vPlay:not([hidden])'); const t0 = await p.evaluate(() => ({ t: ms.G.t, c: ms.G.complaints, ended: ms.G.ended }))
    expect(t0.t < 1 && !t0.ended && t0.c === 0, JSON.stringify(t0)); await p.context().close(); return r
  })
  if (want('press')) await t(`${en} 本物の指で押す: 4つの設備・クールダウン中は効かない・放送は切り替え・カメラごとのボタン`, async () => {
    const p = await open(browser, { hasTouch: true }, '?seed=9')
    await toPlay(p); await p.waitForSelector('#vPlay:not([hidden])')
    await p.evaluate(() => { ms.dbg.pause(true); window.__clk = []; for (const id of ['kDoor', 'kBc', 'kLights']) document.getElementById(id).addEventListener('click', () => __clk.push(id)) })
    const tap = async id => { await p.waitForSelector(id + ':not([hidden])'); const b = await p.$(id); const r = await b.boundingBox(); await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(60) }
    await tap('#kDoor'); const d1 = await p.evaluate(() => ms.G.eq.door.on)
    await tap('#kDoor'); await tap('#kDoor'); const d2 = await p.evaluate(() => ({ on: ms.G.eq.door.on, cd: ms.G.eq.door.cdUntil - ms.G.t }))
    await tap('#c3'); await tap('#kLights'); const l1 = await p.evaluate(() => ms.G.eq.lights.on)
    await tap('#kLights'); await tap('#c5'); await tap('#kOffice'); const o1 = await p.evaluate(() => ms.G.eq.office.on); await tap('#kOffice')
    // 放送は切り替え: 1回押すと始まり、離しても続き、もう1回で止まる
    await tap('#kBc'); await p.evaluate(() => { ms.dbg.pause(false) }); await p.waitForTimeout(400); const bc = await p.evaluate(() => ms.G.eq.bc.on); await tap('#kBc'); const bc2 = await p.evaluate(() => ms.G.eq.bc.on)
    await p.evaluate(() => { ms.dbg.pause(true) })
    // そのカメラで使える設備だけ出る（2026-12-20）。監視室の画面は一覧に無い
    const vis = {}
    for (const c of [1, 2, 3, 4, 5]) { await tap('#c' + c); await p.waitForTimeout(80); vis[c] = await p.evaluate(() => ['kBc', 'kDoor', 'kLights', 'kOffice'].filter(id => !document.getElementById(id).hidden).join(',')) }
    const exp = { 1: 'kBc,kDoor', 2: 'kBc,kDoor', 3: 'kBc,kLights', 4: 'kBc,kLights', 5: 'kBc,kOffice' }
    const noOffice = await p.evaluate(() => !document.getElementById('bOffice') && ms.input({ type: 'door' }) === false)
    expect(JSON.stringify(vis) === JSON.stringify(exp) && noOffice, JSON.stringify({ vis, noOffice }))
    expect(d1 && !d2.on && d2.cd > 7 && l1 && o1 && bc && !bc2, JSON.stringify({ d1, d2, l1, o1, bc, bc2, clk: await p.evaluate(() => __clk) })); expect(!p.errs.length, p.errs.join('|')); await p.context().close(); return true
  })
  if (want('pause')) await t(`${en} 裏に回ると止まり、押すまで進まない`, async () => {
    const p = await open(browser, {}, '?seed=4'); await toPlay(p); await p.waitForSelector('#vPlay:not([hidden])'); await p.waitForTimeout(300)
    await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
    const t1 = await p.evaluate(() => ms.G.t); await p.waitForTimeout(800); const t2 = await p.evaluate(() => ms.G.t)
    const shown = await p.evaluate(() => !document.getElementById('pause').hidden)
    await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }) }); await p.click('#bResume'); await p.waitForTimeout(400); const t3 = await p.evaluate(() => ms.G.t)
    expect(t2 === t1 && shown && t3 > t2, JSON.stringify({ t1, t2, t3, shown })); await p.context().close(); return true
  })
  if (want('mute')) await t(`${en} テスト中は無音`, async () => {
    const p = await open(browser); await toPlay(p); await p.waitForSelector('#vPlay:not([hidden])'); await p.waitForTimeout(500)
    const r = await p.evaluate(() => ({ ok: window.__muteOk(), calls: window.__soundCalls })); expect(r.ok, 'not muted'); await p.context().close(); return r
  })

  // やられる瞬間（2026-12-19）: 6種それぞれ、扉→迫る（叫び）→砂嵐→日報。聞かれた時は前置きつき
  if (want('death')) for (const [ty, how] of [['WHITE_WOMAN'], ['FACELESS_MAN'], ['FAKE_CUSTOMER', 'heard'], ['WAREHOUSE_SHADOW'], ['FAKE_EMPLOYEE'], ['CAMERA_WOMAN']]) await t(`${en} やられる瞬間 ${ty}${how ? '（聞かれた）' : ''}`, async () => {
    const p = await open(browser, {}, '?seed=13'); await toPlay(p); await p.waitForSelector('#vPlay:not([hidden])'); await p.waitForTimeout(300)
    // 画面全体の顔: #jump が画面いっぱいに出て、中身が真っ黒でない（明るさのばらつき）
    const jump = () => p.evaluate(() => { const c = document.getElementById('jump'), r = c.getBoundingClientRect(); if (c.hidden) return { shown: false }; const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let n = 0, s = 0, s2 = 0; for (let q = 0; q < d.length; q += 4 * 97) { const v = (d[q] + d[q + 1] + d[q + 2]) / 3; n++; s += v; s2 += v * v } const m = s / n; return { shown: true, full: r.width >= innerWidth - 1 && r.height >= innerHeight - 1, mean: Math.round(m), sd: Math.round(Math.sqrt(s2 / n - m * m)) } })
    const t0 = Date.now(); await p.evaluate(([ty, how]) => ms.dbg.kill(ty, how || null), [ty, how])
    await p.waitForFunction(() => !!ms.UI.death, null, { timeout: 2000 }); const st = await p.evaluate(() => ({ d: !!ms.UI.death, pre: ms.UI.death.pre }))
    // 間の間はまだ出ない・その後すぐ画面全体に出る
    const a = await jump()
    await p.waitForFunction(() => ms.UI.death && ms.UI.death.te > 0.6, null, { timeout: 3000 }); const b2 = await jump()
    await p.screenshot({ path: `shots/${en}-death-${ty}.png` })
    await p.waitForSelector('#vEnd:not([hidden])', { timeout: 6000 }); const ms2 = Date.now() - t0
    const r = await p.evaluate(() => ({ scream: Snd.played.scream || 0, death: Snd.played.death || 0, te: +ms.UI.death.te.toFixed(2), head: document.getElementById('eHead').className, mimic: Snd.played.mimic || 0, breath: Snd.played.breath || 0 }))
    expect(st.d && (how ? st.pre === 0.5 : st.pre === 0), 'start ' + JSON.stringify(st))
    expect(r.scream >= 1 && r.death === 1 && r.head === 'dead' && r.te >= 1.9, JSON.stringify(r))
    expect(ms2 >= 1800 && ms2 <= (how ? 3800 : 3300), 'len ' + ms2)
    expect(!a.shown && b2.shown && b2.full && b2.sd >= 8, 'jump ' + JSON.stringify({ a, b2 }))
    const hid = await p.evaluate(() => document.getElementById('jump').hidden); expect(hid, 'jump left on result')
    const diff = b2.sd
    expect(!how || r.breath + r.mimic >= 1, 'heard prefix')
    expect(!p.errs.length, p.errs.slice(0, 3).join(' | ')); await p.context().close(); return { ms: ms2, diff }
  })
  if (want('fake')) await t(`${en} フェイクの驚かし: 1夜2回の時刻・一瞬だけ画面全体に出て消える・中身は変えない`, async () => {
    const p = await open(browser, {}, '?seed=21'); await toPlay(p); await p.waitForSelector('#vPlay:not([hidden])'); await p.waitForTimeout(200)
    const at = await p.evaluate(() => ms.dbg.fakeAt().slice())
    await p.evaluate(() => ms.dbg.pause(true))
    const snap = () => p.evaluate(() => JSON.stringify(ms.G, (k, v) => typeof v === 'function' ? undefined : v instanceof Set ? [...v] : k === 'events' ? undefined : v))
    const s0 = await snap()
    await p.evaluate(() => ms.dbg.fake('FAKE_CUSTOMER'))
    const a = await p.evaluate(() => document.getElementById('jump').hidden)
    await p.waitForFunction(() => !document.getElementById('jump').hidden, null, { timeout: 2000 }); await p.screenshot({ path: `shots/${en}-fake.png` })
    const t0 = Date.now(); await p.waitForFunction(() => document.getElementById('jump').hidden && !ms.UI.fake, null, { timeout: 3000 }); const shownMs = Date.now() - t0
    const s1 = await snap(); const n = await p.evaluate(() => Snd.played.fake || 0)
    expect(at.length === 2 && at[0] >= 60 && at[0] <= 150 && at[1] >= 210 && at[1] <= 300, 'at ' + JSON.stringify(at))
    expect(a && n === 1 && shownMs < 900 && s0 === s1, JSON.stringify({ a, n, shownMs, same: s0 === s1 }))
    expect(!p.errs.length, p.errs.slice(0, 3).join(' | ')); await p.context().close(); return { at: at.map(Math.round), shownMs }
  })
  if (want('death')) await t(`${en} 解雇はやられる瞬間を出さない`, async () => {
    const p = await open(browser, {}, '?seed=13'); await toPlay(p); await p.waitForSelector('#vPlay:not([hidden])')
    // core の end(G,'fired') と同じ形
    const t0 = Date.now(); await p.evaluate(() => { const G = ms.G; G.ended = { kind: 'fired', cause: 'FIRED', how: null, t: G.t }; G.events.push({ type: 'end', kind: 'fired', cause: 'FIRED' }) })
    await p.waitForSelector('#vEnd:not([hidden])', { timeout: 6000 }); const ms2 = Date.now() - t0
    const d = await p.evaluate(() => ({ death: Snd.played.death || 0, ud: !!ms.UI.death }))
    expect(d.death === 0 && !d.ud && ms2 < 2400, JSON.stringify({ d, ms2 })); await p.context().close(); return ms2
  })
  // 気配と監視室の出来事は見た目と音だけ: 時間を止めた中で起こしても、中身の状態が1つも変わらない
  if (want('presence')) await t(`${en} 気配の音・監視室の出来事は中身を変えない・近いほど鳴る`, async () => {
    const p = await open(browser, {}, '?seed=17'); await toPlay(p); await p.waitForSelector('#vPlay:not([hidden])'); await p.waitForTimeout(200)
    await p.evaluate(() => { ms.input({ type: 'office' }); ms.dbg.step(1) })
    await p.evaluate(() => { ms.dbg.pause(true) })
    const snap = () => p.evaluate(() => JSON.stringify(ms.G, (k, v) => typeof v === 'function' ? undefined : v instanceof Set ? [...v] : k === 'events' ? undefined : v))
    const s0 = await snap()
    for (const k of ['window', 'knob', 'lights']) { await p.evaluate(k => ms.dbg.ofx(k), k); await p.waitForTimeout(1500) }
    const s1 = await snap(); expect(s0 === s1, 'ofx changed state')
    const of = await p.evaluate(() => ['window', 'knob', 'lights'].map(k => Snd.played['ofx:' + k] || 0))
    await p.screenshot({ path: `shots/${en}-ofx.png` })
    // 監視室へ向かう偽物の従業員（廊下）と、扉の前の顔のない男: 止めたまま足音とノックが鳴り続ける
    await p.evaluate(() => { ms.dbg.pause(false); ms.dbg.spawn('FAKE_EMPLOYEE'); const g = ms.G.ghosts.find(g => g.type === 'FAKE_EMPLOYEE'); g.phase('WARNING', 8); ms.dbg.spawn('FACELESS_MAN'); const f = ms.G.ghosts.find(g => g.type === 'FACELESS_MAN'); f.loc = 5; f.phase('ATTEMPTING_ENTRY', 30); ms.dbg.pause(true) })
    const n0 = await p.evaluate(() => ({ near: Snd.played.near || 0, door: Snd.played.door || 0 })); const s2 = await snap()
    await p.waitForTimeout(3000)
    const n1 = await p.evaluate(() => ({ near: Snd.played.near || 0, door: Snd.played.door || 0, prox: ms.dbg.near() })); const s3 = await snap()
    expect(s2 === s3, 'presence changed state')
    expect(of.every(x => x === 1), 'ofx ' + of); expect(n1.near - n0.near >= 2 && n1.door - n0.door >= 1, JSON.stringify([n0, n1]))
    expect(!p.errs.length, p.errs.slice(0, 3).join(' | ')); await p.context().close(); return { of, n0, n1: { near: n1.near, door: n1.door } }
  })
  await browser.close()
}

// マイク: Chromium の偽のマイクに録音を流して、沈黙・普通の声・悲鳴・クリック音が分かれるか（仕様26 マイク）
if (want('mic')) await t('chromium マイク: 沈黙/声/悲鳴/クリックの判定が分かれる・終わるとマイクが止まる', async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${ROOT}/tools/mic-test.wav`] })
  const p = await open(b, { permissions: ['microphone'] }, '?seed=31', () => { window.__micAC = AudioContext.prototype.constructor })
  await p.evaluate(() => { localStorage.removeItem('ms_save_v1'); ms.Mic.log = [] })
  await toPlay(p, 'yes')
  await p.waitForSelector('#vPlay:not([hidden])', { timeout: 15000 })
  await p.evaluate(() => { ms.dbg.speed(1) })
  await p.waitForFunction(() => ms.Mic.log.length && ms.Mic.log[ms.Mic.log.length - 1][0] > 26.5, null, { timeout: 40000 })
  const r = await p.evaluate(() => {
    const L = ms.Mic.log, win = (a, z) => L.filter(x => x[0] >= a && x[0] < z && x[2] !== 'cal').map(x => x[2])
    const frac = (a, z, s) => { const w = win(a, z); return w.length ? +(w.filter(x => x === s).length / w.length).toFixed(2) : -1 }
    return { floor: ms.Mic.floorDb.toFixed(1), voice: ms.Mic.voiceDb.toFixed(1), thr: ms.Mic.thr, quiet1: frac(8, 10.8, 'silent'), voice1: frac(11.4, 13.2, 'voice') + frac(11.4, 13.2, 'scream'), voiceScream: frac(11.4, 13.2, 'scream'), scream: frac(17.3, 18.8, 'scream'), click: 1 - frac(22.9, 23.8, 'silent'), quiet2: frac(24, 27.5, 'silent'), stats: ms.G.stats.screams, voices: ms.G.stats.voices, aware: ms.G.ghosts.map(g => g.aw) }
  })
  writeFileSync(ROOT + '/shots/mic-log.json', JSON.stringify(await p.evaluate(() => ms.Mic.log)))
  // 終わらせて、マイクのトラックが止まるか
  await p.evaluate(() => { ms.G.complaints = 4; ms.dbg.spawn('FAKE_EMPLOYEE'); ms.dbg.step(40) })
  await p.waitForSelector('#vEnd:not([hidden])', { timeout: 10000 })
  const stopped = await p.evaluate(() => !ms.Mic.live() && !ms.Mic.on && !ms.Mic.lastClip)
  r.stopped = stopped
  expect(r.quiet1 >= 0.9 && r.voice1 >= 0.6 && r.voiceScream <= 0.1 && r.scream >= 0.3 && r.click <= 0.05 && r.quiet2 >= 0.9 && stopped, JSON.stringify(r))
  expect(!p.errs.length, p.errs.join('|')); await b.close(); return r
})

server.kill()
const sum = `\n${pass} ok / ${fail} fail`
console.log(sum); writeFileSync(ROOT + '/verify-last.txt', results.join('\n') + sum + '\n')
process.exit(fail ? 1 : 0)
