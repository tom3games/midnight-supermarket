// 画面・音・保存・図鑑。中身の計算は core.js、絵は render.js、マイクは mic.js
import { CFG, GHOST_IDS, DEATH_IDS } from './config.js?v=1'
import { createGame, step, input, setVoice, clock, remaining, spawn, viewing } from './core.js?v=4'
import { initRender, render, ghostShot, resetRender, preloadImages, preloadJump, renderJump, JUMP_BEAT, DEATH_LEN, FAKE_LEN } from './render.js?v=5'
import { Mic } from './mic.js?v=1'
import { T } from './i18n.js?v=3'
import { makeBot } from './bots.js?v=2'

window.__jsUp = 1
const $ = id => document.getElementById(id)
const Q = new URLSearchParams(location.search)
const DEBUG = Q.has('debug')
const SAVE_KEY = 'ms_save_v1'

// ---------- 保存（仕様19。壊れていたら初期値に戻す） ----------
const BLANK = () => ({ v: CFG.saveVersion, plays: 0, clears: 0, overs: 0, fired: 0, bestT: 0, bestPower: 0, seen: {}, handled: {}, anomalies: {}, deaths: {}, ach: {}, lang: null, bgm: 0.8, sfx: 1, micSens: 0, muted: false, tut: 0, calib: null })
function load() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (!s || s.v !== CFG.saveVersion || typeof s.plays !== 'number') return BLANK(); return { ...BLANK(), ...s } } catch (e) { return BLANK() }
}
let SV = load()
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(SV)) } catch (e) {} }

let lang = Q.get('lang') || SV.lang || ((navigator.language || 'ja').startsWith('ja') ? 'ja' : 'en')
let L = T[lang]

// ---------- 音 ----------
Snd.def({
  scan: 'snd/scan.mp3', chime: 'snd/chime.mp3', autodoor: 'snd/autodoor.mp3', knock: ['snd/knock_a.mp3?v=2', 'snd/knock_b.mp3?v=2', 'snd/knock_c.mp3'],
  step: ['snd/stepi1.mp3', 'snd/stepi2.mp3', 'snd/stepw1.mp3', 'snd/stepw2.mp3'], st: ['snd/st1.mp3?v=2', 'snd/st2.mp3?v=2', 'snd/st3.mp3?v=2'], sw: ['snd/sw1.mp3', 'snd/sw2.mp3'],
  lock: 'snd/lock.mp3', unlock: 'snd/unlock.mp3', box: ['snd/box1.mp3', 'snd/box2.mp3'], heart: 'snd/heart.mp3', breath: 'snd/breath.mp3?v=2', key: 'snd/key1.mp3', clock: 'snd/clock.mp3',
  scream: ['snd/scr1.mp3', 'snd/scr2.mp3'], creak: ['snd/creak1.mp3', 'snd/creak2.mp3'], dopen: 'snd/dopen.mp3',
})
const CALM = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches } catch (e) { return false } }
function bedLevel(v, sec = 0.15) { if (!Snd.ctx || !Snd.bed) return; const g = Snd.bed.gain, t = Snd.now(); try { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + sec) } catch (e) {} }
Snd.setMute(SV.muted)
const vol = k => (k === 'bgm' ? SV.bgm : SV.sfx)
function sfx(n, o = {}) { return Snd.play(n, { ...o, vol: (o.vol ?? 1) * vol('sfx') }) }
function bed(on) {
  if (!on) { Snd.loop('bgm', null); Snd.loop('amb', null); Snd.loop('store', null); return }
  Snd.loop('bgm', 'snd/bgm.mp3', 0.3 * vol('bgm')); Snd.loop('amb', 'snd/amb_fridge.mp3', 0.22 * vol('sfx')); Snd.loop('store', 'snd/amb_store.mp3', 0.05 * vol('sfx'))
}
function bgmRate(r) { const l = Snd.loops.bgm; if (l && l.node) try { l.node.playbackRate.setTargetAtTime(r, Snd.now(), 0.4) } catch (e) {} }
function reverseBgm(on) {
  if (!Snd.ctx) return
  if (on) {
    const b = Snd.bufs['snd/bgm.mp3']; if (!b || b === 'loading') return
    if (!Snd.bufs['rev:bgm']) { const r = Snd.ctx.createBuffer(b.numberOfChannels, b.length, b.sampleRate); for (let ch = 0; ch < b.numberOfChannels; ch++) { const s = b.getChannelData(ch), d = r.getChannelData(ch); for (let i = 0; i < s.length; i++) d[i] = s[s.length - 1 - i] } Snd.bufs['rev:bgm'] = r }
    Snd.loop('bgm', 'rev:bgm', 0.3 * vol('bgm'), 0.1)
  } else Snd.loop('bgm', 'snd/bgm.mp3', 0.3 * vol('bgm'), 0.3)
}
// 声の真似（偽物の従業員・A13）: 最後の放送を低く・こもらせて鳴らす。端末の中だけ
function playMimic(muffled) {
  const clip = Mic.lastClip; if (!clip || !Snd.ctx || Snd.away) return false
  const c = Snd.ctx, b = c.createBuffer(1, clip.data.length, clip.rate); b.getChannelData(0).set(clip.data)
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = muffled ? 0.84 : 0.95; g.gain.value = 0.9 * vol('sfx')
  s.connect(g); g.connect(muffled ? Snd.muf : Snd.sfxBus); s.start(); Snd.played.mimic = (Snd.played.mimic || 0) + 1
  return true
}

// ---------- 画面の切り替え ----------
const VIEWS = ['vTitle', 'vNotice', 'vMic', 'vCalib', 'vPlay', 'vEnd']
function show(id) { for (const v of VIEWS) $(v).hidden = v !== id; UI.view = id }
const UI = { view: '', paused: false, G: null, bot: null, speed: 1, last: 0, frozen: false, newFound: [], micMode: false, toasts: [] }

function texts() {
  L = T[lang]; document.documentElement.lang = lang
  $('bLang').textContent = L.lang; $('tJa').textContent = L.title; $('tEn').textContent = L.titleEn; $('tCatch').textContent = L.catch
  $('bStart').textContent = L.start; $('bManual').textContent = L.manual; $('bBook').textContent = L.book; $('bSet').textContent = L.settings
  $('tStats').textContent = SV.plays ? L.stats(SV.plays, SV.clears) : ''
  $('nH').textContent = L.notice.head; $('nS').textContent = L.notice.sub; $('nSign').textContent = L.notice.sign; noticePage(UI.np || 0, false)
  $('mH').textContent = L.micAsk.head; $('mB').textContent = L.micAsk.body; $('mP').textContent = L.micAsk.privacy; $('bMicYes').textContent = L.micAsk.yes; $('bMicNo').textContent = L.micAsk.no
  for (let i = 1; i <= 6; i++) { const b = $('c' + i); if (b) b.querySelector('small').textContent = L.cams[i] }
  $('kBc').querySelector('b').textContent = L.eq.bc; $('kDoor').querySelector('b').textContent = L.eq.door; $('kLights').querySelector('b').textContent = L.eq.lights; $('kOffice').querySelector('b').textContent = L.eq.office
  $('smH').textContent = L.manualHead; $('smF').textContent = L.manualFoot
  $('smL').innerHTML = GHOST_IDS.map((g, i) => `<div class="rule"><i>${i + 1}</i><span>${L.rules[g]}</span></div>`).join('')
  for (const x of document.querySelectorAll('[data-close]')) x.textContent = L.close
  $('ssH').textContent = L.settings; $('ssB').textContent = L.set.bgm; $('ssS').textContent = L.set.sfx; $('ssM').textContent = L.set.mic; $('bReset').textContent = L.set.reset
  $('pT').textContent = L.paused; $('bResume').textContent = L.resume
  $('bRetry').textContent = L.result.retry; $('bBook2').textContent = L.book; $('bTitle').textContent = lang === 'ja' ? 'タイトル' : 'Title'
  $('sndW').style.display = SV.muted ? 'none' : ''
}

// ---------- タイトル ----------
function titleBg() {
  const G = createGame({ seed: 7 }); G.view = { mode: 'cam', cam: 1 }; G.t = 150; spawn(G, 'WHITE_WOMAN')
  const tb = $('tBg'), cvv = $('cv'); initRender(cvv); render(G, 1, {}); render(G, 2, {}); tb.getContext('2d').drawImage(cvv, 0, 0)
}
$('bLang').onclick = () => { lang = lang === 'ja' ? 'en' : 'ja'; SV.lang = lang; save(); texts() }
$('bSnd').onclick = () => { SV.muted = !SV.muted; Snd.setMute(SV.muted); save(); texts() }
$('bStart').onclick = () => { Snd.init(); sfx('sw'); if (SV.tut && UI.micChosen != null) return beginShift(); noticePage(0, false); show('vNotice') }
// 勤務前の貼り紙: 2件ずつ。右のボタンで次へ、最後のページで了解（2026-12-20 本人。読んでいる間に下の広告が読み込まれる）
const NOTICE_PER = 2
function noticePage(i, anim = true) {
  const items = L.notice.items, n = Math.ceil(items.length / NOTICE_PER)
  UI.np = Math.max(0, Math.min(n - 1, i))
  const ol = $('nL'); ol.start = UI.np * NOTICE_PER + 1
  ol.innerHTML = items.slice(UI.np * NOTICE_PER, UI.np * NOTICE_PER + NOTICE_PER).map((t, k) => `<li${UI.np * NOTICE_PER + k === 4 ? ' class="warn"' : ''}>${t}</li>`).join('')
  if (anim) { ol.classList.remove('in'); void ol.offsetWidth; ol.classList.add('in') }
  $('nPg').textContent = `${UI.np + 1}/${n}`
  $('bNoticeNext').firstElementChild.textContent = UI.np < n - 1 ? L.notice.next : L.notice.ok
}
$('bNoticeNext').onclick = () => {
  const n = Math.ceil(L.notice.items.length / NOTICE_PER)
  if (UI.np < n - 1) { sfx('sw', { vol: 0.4 }); return noticePage(UI.np + 1) }
  SV.tut = 1; save(); show('vMic'); $('micMsg').textContent = ''
}
$('bMicNo').onclick = () => { UI.micMode = false; UI.micChosen = false; beginShift() }
$('bMicYes').onclick = async () => {
  try { await Mic.request(); UI.micMode = true; UI.micChosen = true; if (SV.calib) { Mic.floorDb = SV.calib[0]; Mic.voiceDb = SV.calib[1]; Mic.sens = SV.micSens; Mic.setThresholds(); beginShift() } else calibrate() }
  catch (e) { $('micMsg').textContent = L.micAsk.denied; UI.micMode = false; UI.micChosen = false; setTimeout(beginShift, 1400) }
}
// キャリブレーション（仕様10.2）: 3秒の環境音 → 普通の声
async function calibrate() {
  show('vCalib'); Mic.sens = SV.micSens
  const phase = (key, sec) => new Promise(res => {
    $('calT').textContent = L.calib[key]; $('calS').textContent = L.calib[key + 'Sub']
    Mic.calibStart(key); const t0 = performance.now()
    const f = () => { Mic.calibSample(); const el = (performance.now() - t0) / 1000; $('calN').textContent = Math.max(0, Math.ceil(sec - el)); $('calMeter').firstElementChild.style.width = Math.max(0, Math.min(100, (Mic.db + 80) / 70 * 100)) + '%'; if (el >= sec) { Mic.calibEnd(); res() } else requestAnimationFrame(f) }
    f()
  })
  await phase('quiet', CFG.mic.ambientSec); await phase('speak', CFG.mic.voiceSec)
  SV.calib = [Mic.floorDb, Mic.voiceDb]; save()
  $('calT').textContent = L.calib.done; $('calS').textContent = ''; $('calN').textContent = ''
  setTimeout(beginShift, 500)
}

// ---------- 勤務 ----------
async function beginShift() {
  if (UI.micChosen && !Mic.on) { try { await Mic.request(); Mic.floorDb = SV.calib[0]; Mic.voiceDb = SV.calib[1]; Mic.sens = SV.micSens; Mic.setThresholds() } catch (e) { UI.micMode = false } }
  const seed = Q.get('seed') ? +Q.get('seed') : undefined
  UI.G = createGame({ seed, mic: UI.micMode && Mic.on })
  UI.newFound = []; UI.endShown = false; UI.knockAt = 0; UI.mimicAt = 0; UI.pending = []; UI.bcHeld = false; UI.death = null; UI.ofx = null; UI.ofxCd = 4; UI.pres = { step: {}, door: {}, far: 3 }; UI.fake = null; UI.fakeAt = fakePlan(); UI.botObj = UI.botKind ? makeBot(UI.botKind, UI.G.seed) : null
  $('toast').innerHTML = ''; resetRender(); $('jump').hidden = true
  show('vPlay'); hud(UI.G); SV.plays++; save()   // ボタン列を最初のコマから今のカメラに合わせる（全部並んだ一瞬に押すとずれる）
  Snd.init(); bedLevel(1, 0.05); bed(true); bgmRate(1)
  $('kBc').classList.toggle('hint', SV.plays <= 1)
  UI.last = performance.now()
  window.__msPlaying = true
}

// 設備のボタン。全部押すたびに入／切（放送も 2026-12-20 本人「押してる間より切り替えで」）
const kBc = $('kBc')
function bcToggle() {
  const G = UI.G; if (!G || UI.paused || G.ended) return
  if (G.eq.bc.on) { UI.bcHeld = false; input(G, { type: 'bcEnd' }); return }
  if (G.eq.bc.needRelease) input(G, { type: 'bcEnd' })   // 長さの上限で止まった後
  if (input(G, { type: 'bcStart' })) { UI.bcHeld = true; onBcStart() }
}
const bcUp = () => { if (UI.G && UI.G.eq.bc.on) input(UI.G, { type: 'bcEnd' }); UI.bcHeld = false }
kBc.addEventListener('click', bcToggle)
kBc.addEventListener('contextmenu', e => e.preventDefault())
function onBcStart() { sfx('chime', { vol: 0.5, jitter: 0 }); if (UI.G.mic) Mic.recStart(); UI.G.hasVoice = UI.G.hasVoice || !!Mic.lastClip }
const press = (id, type) => $(id).addEventListener('click', () => { if (UI.G && !UI.paused) input(UI.G, { type }) })
press('kDoor', 'door'); press('kLights', 'lights'); press('kOffice', 'office_lock')
for (const b of document.querySelectorAll('#map [data-cam]')) b.addEventListener('click', () => { if (UI.G && !UI.paused && input(UI.G, { type: 'cam', cam: +b.dataset.cam })) hud(UI.G) })
// PC のキー: 1〜5 カメラ / スペース 放送 / D 入口 / L 消灯 / K 監視室ロック（監視室の画面は選べない: 2026-12-20 本人）
addEventListener('keydown', e => {
  if (UI.view !== 'vPlay' || !UI.G || UI.paused || e.repeat) return
  const k = e.key.toLowerCase()
  if (k >= '1' && k <= '6') input(UI.G, { type: 'cam', cam: +k })
  else if (k === ' ') { e.preventDefault(); bcToggle() }
  else if (k === 'd') input(UI.G, { type: 'door' }); else if (k === 'l') input(UI.G, { type: 'lights' }); else if (k === 'k') input(UI.G, { type: 'office_lock' })
})

// マニュアル（読んでいる間も時間は進む: 仕様21）
const sheet = (id, on) => { $(id).hidden = !on }
$('bMan').onclick = () => sheet('sManual', true); $('bManual').onclick = () => sheet('sManual', true)
for (const x of document.querySelectorAll('[data-close]')) x.onclick = () => x.closest('.sheet').hidden = true
$('bBook').onclick = $('bBook2').onclick = () => { book(); sheet('sBook', true) }
$('bSet').onclick = () => { $('rBgm').value = SV.bgm; $('rSfx').value = SV.sfx; $('rMic').value = SV.micSens; sheet('sSet', true) }
$('rBgm').oninput = e => { SV.bgm = +e.target.value; save() }
$('rSfx').oninput = e => { SV.sfx = +e.target.value; save() }
$('rMic').oninput = e => { SV.micSens = +e.target.value; Mic.sens = SV.micSens; Mic.setThresholds(); save() }
$('bReset').onclick = () => { const keep = { lang: SV.lang, bgm: SV.bgm, sfx: SV.sfx, micSens: SV.micSens, calib: SV.calib }; SV = { ...BLANK(), ...keep }; save(); $('bReset').textContent = L.set.resetOk; texts() }

function book() {
  $('sbH').textContent = L.bookHead
  $('sbG').innerHTML = GHOST_IDS.map(g => SV.seen[g] ? `<div class="cell"><b>${L.ghosts[g][0]}</b>${L.ghosts[g][1]}${SV.handled[g] ? `<br><em>${L.handledMark}</em>` : ''}</div>` : `<div class="cell no"><b>${L.unknown}</b></div>`).join('')
  $('sbAH').textContent = lang === 'ja' ? '特殊な現象' : 'Anomalies'
  $('sbA').innerHTML = CFG.anomalies.map(a => SV.anomalies[a.id] ? `<div class="cell"><b>${a.id}</b>${L.anomalies[a.id]}</div>` : `<div class="cell no"><b>${a.id}</b>${L.unknown}</div>`).join('')
  $('sbDH').textContent = L.deathsHead
  $('sbD').innerHTML = DEATH_IDS.map(d => SV.deaths[d] ? `<div class="cell"><b>${L.deathCause[d]}</b>${SV.deaths[d]}</div>` : `<div class="cell no"><b>${L.unknown}</b></div>`).join('')
  $('sbCH').textContent = L.achHead
  $('sbC').innerHTML = Object.keys(L.ach).map(k => `<div class="cell${SV.ach[k] ? '' : ' no'}"><b>${L.ach[k][0]}</b>${L.ach[k][1]}</div>`).join('')
}

// ---------- 毎フレーム ----------
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - UI.last) / 1000); UI.last = now
  const G = UI.G
  if (UI.view !== 'vPlay' || !G) return
  if (!UI.paused && !UI.frozen && !G.ended) {
    if (G.mic) {
      const st = Mic.classify(dt, Snd.level())
      setVoice(G, st)
    }
    const n = UI.speed
    for (let i = 0; i < n; i++) { if (UI.botObj) UI.botObj.run(G, dt); step(G, dt) }
  }
  handleEvents(G)
  if (!UI.paused && !G.ended) { presence(G, dt); officeFx(G, dt); fakeTick(G) }
  if (UI.fake && !UI.death) fakeDraw(now / 1000)
  if (UI.death) { const d = UI.death; d.te = now / 1000 - d.t0; deathSound(d); if (d.te >= JUMP_BEAT) { const j = $('jump'); j.hidden = false; renderJump(j, now / 1000, d) } }   // 間の間は監視カメラの絵を止めたまま
  else render(G, now / 1000, { camName: c => L.cams[c], broken: L.broken, onScare: onScare, ofx: UI.ofx })
  hud(G)
  if (G.ended && !UI.endShown) { UI.endShown = true; setTimeout(() => finish(G), G.ended.kind === 'win' ? 600 : UI.death ? (DEATH_LEN + UI.death.pre) * 1000 + 80 : 1500) }
}

function onScare() { sfx('st', { vol: 0.9 }); sfx('breath', { vol: 0.6, delay: 0.2 }); Snd.duck(0.1, 2.5) }

function handleEvents(G) {
  for (const e of G.events) {
    switch (e.type) {
      case 'bcEnd': { const valid = e.valid; if (G.mic) Mic.recEnd(valid); if (valid && G.mic && Mic.lastClip) G.hasVoice = true; UI.bcHeld = UI.bcHeld && false; kBc.classList.remove('hint'); break }
      case 'door': sfx(e.on ? 'lock' : 'unlock', { vol: 0.7 }); break
      case 'office': sfx(e.on ? 'lock' : 'unlock', { vol: 0.9 }); break
      case 'lights': sfx('sw', { vol: 0.8 }); break
      case 'autodoor': if (viewing(G, 2) || viewing(G, 1)) sfx('autodoor', { vol: 0.35 }); break
      case 'doorTry': sfx('autodoor', { vol: viewing(G, 2) ? 0.6 : 0.25, rate: 0.72, jitter: 0 }); break
      case 'scanOut': for (let i = 0; i < 3; i++) sfx('scan', { vol: viewing(G, 3) ? 0.45 : 0.15, delay: i * 0.5 + Math.random() * 0.2 }); break
      // 'footsteps'（監視室へ向かい始めた）は presence() が近さに合わせて鳴らし続ける
      case 'knock': UI.knockAt = G.t; sfx('knock', { vol: 0.9 }); Snd.duck(0.2, 3); break
      case 'doorknob': sfx('key', { vol: 0.8, dest: 'muf' }); sfx('unlock', { vol: 0.6, delay: 0.5, rate: 0.9 }); Snd.duck(0.1, 4); break
      case 'flicker': sfx('sw', { vol: 0.3, dest: 'muf' }); break
      case 'camBreak': sfx('st', { vol: 0.7 }); break
      case 'shadowShow': sfx('box', { vol: viewing(G, 4) ? 0.7 : 0.3, dest: 'muf' }); break
      case 'complaint': toast(L.complaints[e.kind][Math.floor(Math.random() * L.complaints[e.kind].length)], 'c', e.n); break
      case 'managerWarn': setTimeout(() => toast(L.managerWarn, 'boss'), 900); break
      case 'blackout': bed(false); sfx('sw', { vol: 1, rate: 0.7 }); break
      case 'reveal': if (e.reaction === 'mimic' && !playMimic(false)) sfx('breath', { vol: 0.5 }); break
      case 'anomaly': anomalySound(G, e.id); if (G.power > 0) Snd.duck(0.02, 0.6); break   // 軽い怪奇現象: 一瞬音が途切れる
      case 'spawn': if (e.ghost === 'CAMERA_WOMAN') repeatPhrase(); break
      case 'anomalyEnd': if (e.id === 'A10') reverseBgm(false); break
      case 'seen': if (!SV.seen[e.ghost]) UI.newFound.push(L.ghosts[e.ghost][0]); SV.seen[e.ghost] = 1; break
      case 'anomalySeen': if (!SV.anomalies[e.id]) UI.newFound.push(L.anomalies[e.id]); SV.anomalies[e.id] = 1; break
      case 'end': window.__msPlaying = false; if (e.kind === 'fired') toast(L.fired, 'fire'); if (e.kind === 'dead') startDeath(e.cause, e.how); break
    }
  }
  G.events.length = 0
  // 監視室前の気配: ノックと声の真似（端末内の録音だけ）
  const fe = G.ghosts.find(g => g.type === 'FAKE_EMPLOYEE' && (g.st === 'ATTEMPTING_ENTRY' || g.st === 'BLOCKED'))
  if (fe && G.t - UI.knockAt > 2.6) { UI.knockAt = G.t; if (Mic.lastClip && G.t - UI.mimicAt > 6 && Math.random() < 0.5) { UI.mimicAt = G.t; playMimic(true) } else sfx('knock', { vol: 0.8 }) }
  // BGM: 近づくと少し低く、監視室の前では消える（仕様16）
  const near = G.ghosts.some(g => g.st === 'APPROACHING' || g.st === 'OFFICE_APPROACH'), door = G.ghosts.some(g => g.loc === 5 && (g.st === 'ATTEMPTING_ENTRY' || g.st === 'BLOCKED'))
  { const sl = Snd.loops.store; if (sl && sl.g) try { sl.g.gain.setTargetAtTime(G.power > 0 && (viewing(G, 3) || viewing(G, 2)) ? 0.14 * vol('sfx') : 0.03 * vol('sfx'), Snd.now(), 0.3) } catch (e) {} }
  if (G.power > 0 && !G.ended) { bgmRate(near ? 0.93 : 1); const l = Snd.loops.bgm; if (l && l.g) try { l.g.gain.setTargetAtTime(door ? 0.0001 : 0.3 * vol('bgm'), Snd.now(), 0.3) } catch (e) {} }
}
// ---------- やられる瞬間（絵は render.js の renderJump）----------
// 2026-12-20 本人「バッ！と出てきて襲われる感じ」「スマホの画面全体に相手の顔」「ドアが揺れて、これから襲われるってわかる」:
// 扉が開く前置きをやめた。音が消えて映像が止まる一瞬の間（JUMP_BEAT 秒）→ いきなり画面全体に顔＋叫び → 砂嵐 → 日報
// 聞かれて死んだ時（how === 'heard'）は、その前に 0.5秒の暗がりで自分の声を一瞬鳴らす
function startDeath(type, how) {
  const pre = how === 'heard' ? 0.5 : 0
  UI.death = { type, how, pre, t0: performance.now() / 1000 + pre, te: -pre, calm: CALM(), done: {} }
  UI.ofx = null; UI.fake = null; bedLevel(0, 0.04); Snd.duck(0.0, 0.4)
  if (pre) { if (!playMimic(false)) sfx('breath', { vol: 0.6 }) }
  Snd.played.death = (Snd.played.death || 0) + 1
}
const SCREAM_RATE = { WHITE_WOMAN: 0.85, FACELESS_MAN: 0.55, FAKE_CUSTOMER: 0.75, WAREHOUSE_SHADOW: 0.6, FAKE_EMPLOYEE: 0.95, CAMERA_WOMAN: 0.8 }
function deathSound(d) {
  const te = d.te, once = (k, at, f) => { if (te >= at && !d.done[k]) { d.done[k] = 1; f() } }
  once('hit', JUMP_BEAT, () => {
    const r = SCREAM_RATE[d.type] || 0.8
    sfx('scream', { vol: 1, rate: r, jitter: 0.02 }); sfx('scream', { vol: 0.6, rate: r * 0.8, jitter: 0.02, delay: 0.03 })
    sfx('st', { vol: 0.9, rate: 1.15 }); sfx('dopen', { vol: 0.9, rate: 1.3 })
    Snd.played.scream = (Snd.played.scream || 0) + 1
  })
  once('static', DEATH_LEN - 0.4, () => sfx('st', { vol: 0.7, rate: 0.8 }))
}

// ---------- フェイクの驚かし（2026-12-20 本人「フェイクの驚かしも入れて」）----------
// 1夜に2回。1時〜2時半と3時半〜5時に1回ずつ（時刻は毎晩ちがう）。音が消える一瞬の間 → 画面全体に顔が 0.42秒 → 何事も無かったように戻る。
// 見た目と音だけで中身（core）は変えない。ただしマイクありで叫べば、本物の叫びとして聞かれる（このゲームの「叫ぶな」）
// 扉の前に本物がいる・停電・放送中・やられた後は出さず、5秒ずつ後ろへずらす
const FAKE_FACES = ['WHITE_WOMAN', 'FACELESS_MAN', 'FAKE_CUSTOMER', 'FAKE_EMPLOYEE', 'CAMERA_WOMAN', 'WAREHOUSE_SHADOW']
const H1 = CFG.shift.seconds / 6
function fakePlan() { return [H1 * (1 + Math.random() * 1.5), H1 * (3.5 + Math.random() * 1.5)] }
function fakeTick(G) {
  if (UI.fake || !UI.fakeAt || !UI.fakeAt.length || G.t < UI.fakeAt[0]) return
  if (UI.death || !G.power || G.eq.bc.on || G.ghosts.some(g => g.loc === 5 && DOOR_ST.has(g.st))) { UI.fakeAt[0] = G.t + 5; return }
  UI.fakeAt.shift(); startFake()
}
function startFake(type) {
  const seen = FAKE_FACES.filter(g => SV.seen[g]), pool = seen.length ? seen : ['WHITE_WOMAN', 'CAMERA_WOMAN']
  UI.fake = { type: type || pool[Math.floor(Math.random() * pool.length)], t0: performance.now() / 1000, te: 0, fake: true, calm: CALM(), hit: false }
  bedLevel(0, 0.03)
}
function fakeDraw(t) {
  const f = UI.fake, j = $('jump'); f.te = t - f.t0
  if (f.te < JUMP_BEAT) return
  if (!f.hit) { f.hit = true; sfx('st', { vol: 0.95, rate: 1.2 }); sfx('scream', { vol: 0.7, rate: 1.05, jitter: 0.03 }); sfx('dopen', { vol: 0.6, rate: 1.4 }); Snd.played.fake = (Snd.played.fake || 0) + 1 }
  if (f.te < JUMP_BEAT + FAKE_LEN) { j.hidden = false; renderJump(j, t, f); return }
  j.hidden = true; UI.fake = null; bedLevel(1, 0.6)
}

// ---------- 気配（音・監視室の画面の出来事）。読むだけで中身の状態は変えない ----------
// 監視室への近さ 0〜1。監視室の扉は画面の右にあるので、扉の向こうの音は右から
const DOOR_ST = new Set(['ATTEMPTING_ENTRY', 'BLOCKED', 'SEARCHING'])
const gk = (G, g) => g.dur > 0 ? Math.max(0, Math.min(1, (G.t - g.t0) / g.dur)) : 1
function nearness(G, g) {
  if (g.st === 'RETREATING' || g.st === 'GONE' || g.st === 'ATTACKING') return 0
  if (g.type === 'CAMERA_WOMAN') return g.st === 'FINAL' ? 0.5 : 0
  if (g.loc === 5) return DOOR_ST.has(g.st) ? 1 : g.st === 'OFFICE_APPROACH' || g.st === 'WARNING' ? 0.55 + 0.4 * gk(G, g) : 0.5
  return g.loc === 3 || g.loc === 4 ? 0.3 + 0.06 * (g.stage || 0) : g.loc === 2 ? 0.18 : g.loc === 1 ? 0.08 : 0
}
// 足音の種類: 間（秒）・高さ・大きさ
const STEP = { WHITE_WOMAN: [1.15, 0.8, 0.8], FACELESS_MAN: [0.95, 0.62, 1.15], FAKE_CUSTOMER: [0.42, 1.05, 0.85], WAREHOUSE_SHADOW: [1.3, 0.5, 0.7], FAKE_EMPLOYEE: [0.62, 1, 0.9] }
function presence(G, dt) {
  const P = UI.pres; if (!P) return
  for (const g of G.ghosts) {
    if (g.type === 'CAMERA_WOMAN') continue
    const st = STEP[g.type]; if (!st) continue
    // 廊下を監視室へ: 近づくほど大きく・右へ・壁越しのこもりが取れる
    if (g.loc === 5 && (g.st === 'OFFICE_APPROACH' || (g.type === 'FAKE_EMPLOYEE' && g.st === 'WARNING'))) {
      const k = gk(G, g), iv = st[0] * (1.15 - 0.35 * k)
      P.step[g.uid] = (P.step[g.uid] ?? iv * 0.5) - dt
      if (P.step[g.uid] <= 0) {
        P.step[g.uid] = iv
        if (g.type === 'WAREHOUSE_SHADOW') sfx('box', { vol: (0.18 + 0.5 * k) * st[2], rate: 0.55, pan: 0.2 + 0.45 * k, dest: k < 0.5 ? 'muf' : undefined })
        else sfx('step', { vol: (0.14 + 0.62 * k) * st[2], rate: st[1], jitter: 0.04, pan: 0.15 + 0.5 * k, dest: k < 0.45 ? 'muf' : undefined, room: 0.25 * k })
        Snd.played.near = (Snd.played.near || 0) + 1
      }
    }
    // 扉の前（偽物の従業員のノックと声の真似は handleEvents 側）
    if (g.loc === 5 && DOOR_ST.has(g.st) && g.type !== 'FAKE_EMPLOYEE') {
      const iv = { WHITE_WOMAN: 2.4, FACELESS_MAN: 1.9, FAKE_CUSTOMER: 0.9, WAREHOUSE_SHADOW: 2.6 }[g.type] || 2
      P.door[g.uid] = (P.door[g.uid] ?? 0.6) - dt
      if (P.door[g.uid] <= 0) {
        P.door[g.uid] = iv * (0.85 + Math.random() * 0.3)
        if (g.type === 'WHITE_WOMAN') sfx('creak', { vol: 0.55, rate: 0.7, pan: 0.65 })
        else if (g.type === 'FACELESS_MAN') sfx('knock', { vol: 0.95, rate: 0.62, pan: 0.65, room: 0.3 })
        else if (g.type === 'FAKE_CUSTOMER') sfx('knock', { vol: 0.7, rate: 1.15, pan: 0.65 })
        else { sfx('box', { vol: 0.6, rate: 0.5, pan: 0.65, dest: 'muf' }); sfx('breath', { vol: 0.3, rate: 0.75, pan: 0.6, delay: 0.3 }) }
        Snd.played.door = (Snd.played.door || 0) + 1
      }
    }
  }
  // 売り場・倉庫の遠い気配: 時々、見ていない所から小さく
  P.far -= dt
  if (P.far <= 0) {
    P.far = 5 + Math.random() * 4
    const far = G.ghosts.find(g => (g.loc === 3 || g.loc === 4) && !viewing(G, g.loc) && nearness(G, g) > 0 && g.type !== 'CAMERA_WOMAN')
    if (far) { const pan = far.loc === 4 ? -0.6 : -0.25; if (far.type === 'WAREHOUSE_SHADOW') sfx('box', { vol: 0.22, rate: 0.6, pan, dest: 'muf' }); else sfx('step', { vol: 0.2, rate: (STEP[far.type] || STEP.FAKE_EMPLOYEE)[1], pan, dest: 'muf' }) }
  }
}
// 監視室の画面の出来事: 近いほど起きやすく、何もいない時もまれに起きる。扉の前に本物がいる間は起こさない（本物の合図と混ぜない）
const OFX_LEN = { window: 1.4, knob: 1.3, lights: 0.9 }
function officeFx(G, dt) {
  if (UI.ofx) { UI.ofx.k += dt / OFX_LEN[UI.ofx.kind]; if (UI.ofx.k >= 1) { UI.ofx = null; UI.ofxCd = 6 } return }
  UI.ofxCd -= dt
  if (UI.ofxCd > 0 || G.view.mode !== 'office' || !G.power) return
  if (G.ghosts.some(g => g.loc === 5 && DOOR_ST.has(g.st))) return
  const near = G.ghosts.reduce((m, g) => Math.max(m, nearness(G, g)), 0)
  if (Math.random() < (0.008 + 0.07 * near) * dt) startOfx(near > 0.45 ? ['window', 'knob', 'lights'][Math.floor(Math.random() * 3)] : Math.random() < 0.5 ? 'lights' : 'window')
}
function startOfx(kind) {
  UI.ofx = { kind, k: 0, calm: CALM() }
  if (kind === 'window') { sfx('step', { vol: 0.22, rate: 0.85, pan: 0.6, dest: 'muf' }); sfx('step', { vol: 0.2, rate: 0.85, pan: 0.7, dest: 'muf', delay: 0.6 }) }
  if (kind === 'knob') { sfx('key', { vol: 0.55, pan: 0.6, dest: 'muf' }); sfx('creak', { vol: 0.25, rate: 1.2, pan: 0.6, delay: 0.35 }) }
  if (kind === 'lights') sfx('sw', { vol: 0.35, rate: 1.3, dest: 'muf' })
  Snd.played['ofx:' + kind] = (Snd.played['ofx:' + kind] || 0) + 1
}

// 放送設備の異常: BGM の同じ所が繰り返される（仕様16）
function repeatPhrase() {
  const l = Snd.loops.bgm; if (!l || !l.node || !l.node.buffer) return
  const n = l.node, d = n.buffer.duration, at = (Snd.now() * n.playbackRate.value) % d
  try { n.loopStart = at; n.loopEnd = Math.min(d, at + 0.9); setTimeout(() => { try { n.loopStart = 0; n.loopEnd = 0 } catch (e) {} }, 4000) } catch (e) {}
}
function anomalySound(G, id) {
  if (id === 'A05') for (let i = 0; i < 4; i++) sfx('scan', { vol: 0.3, delay: i * 0.6 })
  if (id === 'A10' && G.power > 0) reverseBgm(true)
  if (id === 'A13') { sfx('chime', { vol: 0.4 }); setTimeout(() => playMimic(false), 900) }
  if (id === 'A03') sfx('autodoor', { vol: 0.3 })
  if (id === 'A04') sfx('box', { vol: 0.4, dest: 'muf' })
  if (id === 'A12') $('c6').hidden = false
}

function toast(text, kind, n) {
  const d = document.createElement('div'); d.className = 'slip' + (kind === 'boss' ? ' boss' : kind === 'fire' ? ' fire' : '')
  d.innerHTML = (kind === 'c' ? `<small>${L.complaintHead} ${n}/5</small>` : '') + text
  $('toast').appendChild(d); setTimeout(() => d.remove(), kind === 'fire' ? 4000 : 2800)
}

const fmtCd = s => Math.ceil(s) + 's'
function hud(G) {
  const { h, m } = clock(G.t)
  $('hClock').innerHTML = `<small>AM</small>${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  const p = G.power; const pb = $('hPower'); pb.querySelector('b').style.width = Math.max(0, p) * 0.3 + 'px'; pb.querySelector('b').style.background = p < 20 ? 'var(--red)' : p < 40 ? 'var(--amber)' : 'var(--green)'; pb.querySelector('span').textContent = Math.ceil(p) + '%'
  $('hComp').innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${i < G.complaints ? 'on' : ''}"></i>`).join('')
  const hm = $('hMic'); hm.className = G.mic ? (G.voice.state === 'scream' ? 'scream' : G.voice.state === 'voice' || G.eq.bc.on ? 'talk' : 'on') : ''
  hm.querySelector('span').textContent = G.mic ? 'MIC' : L.micOff; hm.querySelector('u').style.display = G.mic ? '' : 'none'; hm.querySelector('u b').style.width = Mic.level() * 100 + '%'
  for (let i = 1; i <= 6; i++) { const b = $('c' + i); if (!b) continue; b.classList.toggle('on', G.view.mode === 'cam' && G.view.cam === i); b.disabled = !G.power }
  if (!(G.anomalyNow && G.anomalyNow.id === 'A12')) { $('c6').hidden = true; if (G.view.cam === 6 && G.view.mode === 'cam') input(G, { type: 'cam', cam: G.lastCam || 1 }) }
  // 今のカメラで使える設備だけ出す（2026-12-20 本人「その場所に合った対策のボタンのみ」）。入っている物は、止められるようにどこでも出す
  const cam = G.view.mode === 'cam' && G.power ? G.view.cam : 0, E = G.eq
  const vis = { kBc: (cam >= 1 && cam <= 5) || E.bc.on, kDoor: cam === 1 || cam === 2 || E.door.on, kLights: cam === 3 || cam === 4 || E.lights.on, kOffice: cam === 5 || E.office.on }
  let any = false
  for (const id in vis) { const el = $(id); if (el.hidden === vis[id]) el.hidden = !vis[id]; any = any || vis[id] }
  const pm = $('panelMsg'), msg = !G.power ? L.eqHint.noPower : any ? '' : '—'
  if (pm.hidden !== !msg) pm.hidden = !msg; if (msg && pm.textContent !== msg) pm.textContent = msg
  key('kBc', 'bc', G, '')
  key('kDoor', 'door', G, '')
  key('kLights', 'lights', G, '')
  key('kOffice', 'office', G, '')
  if (DEBUG) dbg(G)
}
function key(id, k, G, why) {
  const r = remaining(G, k), el = $(id), max = CFG.equip[k === 'bc' ? 'broadcast' : k].max
  el.classList.toggle('act', r.on); el.classList.toggle('cd', !r.on && r.cd > 0); el.classList.toggle('na', !!why && !r.on)
  const sm = r.on ? (k === 'bc' ? fmtCd(r.left) + ' ' + L.eqHint.bcStop : fmtCd(r.left)) : r.cd > 0 ? fmtCd(r.cd) : why || (k === 'bc' ? L.eqHint.bc : '')
  if (el.querySelector('small').textContent !== sm) el.querySelector('small').textContent = sm
  el.querySelector('.bar').style.width = r.on ? (r.left / max * 100) + '%' : '0'
}

// ---------- 終わり ----------
function finish(G) {
  const e = G.ended, S = G.stats, R = L.result
  Mic.stop()   // マイクを止めて録音を捨てる（仕様10.7）
  bed(false)
  bedLevel(1, 0.05)
  if (e.kind === 'win') { Snd.loop('bgm', 'snd/bgm_dawn.mp3', 0.3 * vol('bgm')); sfx('chime', { vol: 0.6 }) }
  else if (!UI.death) sfx('st', { vol: 0.8 })
  SV.bestT = Math.max(SV.bestT, e.t); if (e.kind === 'win') { SV.clears++; SV.bestPower = Math.max(SV.bestPower, G.power) } else SV.overs++
  if (e.kind === 'fired') SV.fired++
  if (e.cause) SV.deaths[e.cause] = (SV.deaths[e.cause] || 0) + 1
  for (const g of S.handled) SV.handled[g] = 1
  // 実績（仕様18.3）。マイクを前提にした物はマイクなしでは解けない
  const got = []
  const ach = (k, ok) => { if (ok && !SV.ach[k]) { SV.ach[k] = 1; got.push(L.ach[k][0]) } }
  const win = e.kind === 'win'
  ach('first', win); ach('model', win && G.complaints === 0); ach('steel', win && G.mic && S.screams === 0)
  ach('saver', win && G.power >= 30); ach('edge', win && G.power <= 0); ach('god', win && G.complaints === 4)
  ach('firedOnce', e.kind === 'fired'); ach('scholar', GHOST_IDS.every(g => SV.seen[g]) && CFG.anomalies.every(a => SV.anomalies[a.id]))
  ach('deaths10', SV.overs >= 10); ach('veteran', SV.clears >= 5)
  save()
  // 日報
  const { h, m } = clock(e.t), tm = `${h}:${String(m).padStart(2, '0')}`
  const head = R[e.kind]
  $('eHead').textContent = head; $('eHead').className = e.kind === 'win' ? '' : 'dead'
  const causeTx = e.kind === 'win' ? null : e.how === 'heard' ? L.deathCause.heard : L.deathCause[e.cause]
  $('eLine').textContent = e.kind === 'win' ? R.overtime[G.seed % R.overtime.length] : `${L.result.cause}: ${causeTx}`
  const cells = [[R.survived, `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`], [R.power, Math.ceil(G.power) + '%'], [R.complaints, G.complaints + '/5'], [R.met, S.encountered.size], [R.repelled, S.repelled], [G.mic ? R.screams : R.nomic, G.mic ? S.screams : '-']]
  $('eGrid').innerHTML = cells.map(([a, b]) => `<div>${a}<b>${b}</b></div>`).join('')
  $('eNew').innerHTML = `${R.newFound}: ${UI.newFound.length ? UI.newFound.join(' / ') : R.none}<br>${R.newAch}: ${got.length ? got.join(' / ') : R.none}<br>${G.mic ? R.mic : R.nomic}`
  const shot = ghostShot(); const img = $('eShot')
  if (shot && e.kind !== 'win') { img.src = shot.toDataURL('image/jpeg', 0.7); img.hidden = false } else { img.hidden = true }
  $('jump').hidden = true
  UI.share = L.share(e.kind === 'win' ? null : tm, causeTx) + '\n' + L.tag
  show('vEnd')
}
$('bRetry').onclick = () => { Snd.init(); beginShift() }   // 読み込みを挟まずにすぐ次の勤務へ
$('bTitle').onclick = () => { bed(false); Snd.loop('bgm', null); texts(); show('vTitle') }
$('bShare').onclick = () => { const u = 'https://tom3games.com/play/midnight-supermarket/'; open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(((t, c) => /\n#[^\n]*$/.test(t) ? t.replace(/\n(#[^\n]*)$/, '\n' + c + '\n$1') : t + '\n' + c)(UI.share, ({ ja: '作', ko: '제작' }[(document.documentElement.lang || '').slice(0, 2)] || 'by') + ' @ktomo_dev')) + '&url=' + encodeURIComponent(u), '_blank') }

// ---------- 裏に回ったら止める（仕様24）。戻る時は押してから ----------
function pause() { if (UI.view !== 'vPlay' || !UI.G || UI.G.ended || UI.paused) return; UI.paused = true; bcUp(); $('pause').hidden = false }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pause() })
addEventListener('pagehide', () => { pause(); Mic.stop() })   // 離脱したらマイクを止める（戻ったら勤務に戻る時に取り直す）
$('bResume').onclick = async () => {
  Snd.init()
  if (UI.G && UI.G.mic && !Mic.live()) { Mic.stop(); try { await Mic.request(); Mic.floorDb = SV.calib[0]; Mic.voiceDb = SV.calib[1]; Mic.setThresholds() } catch (e) { UI.G.mic = false } }
  if (Snd.ctx && Snd.ctx.state !== 'running') try { await Snd.ctx.resume() } catch (e) {}
  UI.paused = false; $('pause').hidden = true; UI.last = performance.now()
}

// 拡大を止める（iOS）
for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, e => e.preventDefault(), { passive: false })
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault() }, { passive: false })
let lastTouch = 0; document.addEventListener('touchend', e => { const n = Date.now(); if (n - lastTouch < 320 && !e.target.closest('button,input')) e.preventDefault(); lastTouch = n }, { passive: false })
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false })
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault() }, { passive: false })

// ---------- 開発用（?debug=1 の時だけ: 仕様25） ----------
function dbg(G) {
  const d = $('dbg'); d.hidden = false
  if (!d.dataset.built) {
    d.dataset.built = 1
    d.innerHTML = '<div id="dbT"></div>' + ['+30s', 'pw5', 'comp+1', 'aw+20', ...GHOST_IDS.map(g => 'S:' + g.slice(0, 5)), 'A:rand', 'resetSave'].map(x => `<button data-d="${x}">${x}</button>`).join('')
    d.onclick = e => {
      const x = e.target.dataset.d; if (!x) return; const G = UI.G
      if (x === '+30s') { G.t += 30 } else if (x === 'pw5') G.power = 5; else if (x === 'comp+1') G.complaints++; else if (x === 'aw+20') for (const g of G.ghosts) g.aw = Math.min(100, g.aw + 20)
      else if (x.startsWith('S:')) { const id = GHOST_IDS.find(g => g.startsWith(x.slice(2))); spawn(G, id) }
      else if (x === 'A:rand') { const a = CFG.anomalies[Math.floor(Math.random() * 14)]; G.anomalies.unshift({ ...a, at: G.t }) }
      else if (x === 'resetSave') { SV = BLANK(); save() }
    }
  }
  $('dbT').textContent = `seed ${G.seed}  t ${G.t.toFixed(1)}\nmic ${Mic.db.toFixed(1)}dB ${G.voice.state} sil ${G.voice.silentFor.toFixed(1)}\nthr ${Mic.thr.on.toFixed(0)}/${Mic.thr.scream.toFixed(0)}\n` + G.ghosts.map(g => `${g.type.slice(0, 6)} L${g.loc} ${g.st} aw${g.aw | 0} t${(g.timer || 0).toFixed(1)}`).join('\n') + `\nbc ${remaining(G, 'bc').cd.toFixed(0)} dr ${remaining(G, 'door').cd.toFixed(0)} li ${remaining(G, 'lights').cd.toFixed(0)} of ${remaining(G, 'office').cd.toFixed(0)}`
}

// ---------- 検証の窓口 ----------
window.ms = {
  get G() { return UI.G }, UI, Mic, input: a => input(UI.G, a), setVoice: s => setVoice(UI.G, s), save: () => SV,
  dbg: { pause: v => { UI.frozen = v !== false }, speed: n => { UI.speed = n }, bot: k => { UI.botKind = k; if (UI.G) UI.botObj = makeBot(k, UI.G.seed) }, spawn: id => spawn(UI.G, id), step: s => { for (let i = 0; i < s / 0.05; i++) step(UI.G, 0.05) }, start: (mic = false) => { UI.micMode = mic; UI.micChosen = mic; SV.tut = 1; return beginShift() },
    // 検査用: core の end() と同じ形で死なせる・監視室の出来事を起こす
    kill: (type, how = null) => { const G = UI.G; if (G.ended) return; G.ended = { kind: 'dead', cause: type, how, t: G.t }; const E = G.eq; E.bc.on = E.door.on = E.office.on = E.lights.on = false; G.stats.lastSeenGhost = type; G.events.push({ type: 'end', kind: 'dead', cause: type, how }) },
    ofx: k => startOfx(k), fake: k => startFake(k), fakeAt: () => UI.fakeAt, near: () => UI.G.ghosts.map(g => [g.type, g.loc, g.st, +nearness(UI.G, g).toFixed(2)]) },
}

// ---------- 起動 ----------
texts()
const pre = preloadImages().then(titleBg)
pre.then(() => setTimeout(preloadJump, 300))   // 全画面の顔は後から（起動を遅らせない）
let ldp = 0
const ld = setInterval(() => { ldp = Math.min(100, ldp + 25); $('ldBar').firstElementChild.style.width = ldp + '%' }, 80)
$('ldTx').textContent = L.loading
Promise.all([pre, new Promise(r => setTimeout(r, 450))]).then(() => {
  clearInterval(ld); $('loading').hidden = true; show('vTitle'); window.__msReady = true
  // 開発用（?debug=1&auto=1&kill=幽霊）: 指を使えない所（シミュレーター）で勤務を始め、やられる瞬間を出す
  if (DEBUG && Q.get('auto')) { ms.dbg.start(false); if (Q.get('kill')) setTimeout(() => ms.dbg.kill(Q.get('kill'), Q.get('how')), +(Q.get('at') || 2000)) }
})
requestAnimationFrame(t => { UI.last = t; frame(t) })
