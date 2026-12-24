// 深夜スーパーの中身。DOM に触らない。ブラウザ（game.js）と Node（sim.mjs）で同じ物を動かす。
// 時間は固定刻み（CFG.shift.tick）で進むので、端末の重さで難しさが変わらない（仕様24章）。
import { CFG, GHOST_IDS } from './config.js'

export function rng(seed) {
  let a = seed >>> 0
  const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  f.range = (lo, hi) => lo + (hi - lo) * f()
  f.r = arr => f.range(arr[0], arr[1])
  f.pick = arr => arr[Math.floor(f() * arr.length)]
  f.weighted = pairs => { const s = pairs.reduce((a, p) => a + p[1], 0); let x = f() * s; for (const p of pairs) { x -= p[1]; if (x <= 0) return p[0] } return pairs[pairs.length - 1][0] }
  return f
}

const OFFICE_STATES = new Set(['OFFICE_APPROACH', 'ATTEMPTING_ENTRY', 'BLOCKED', 'SEARCHING'])

export function createGame(opts = {}) {
  const seed = opts.seed ?? (Math.random() * 1e9 | 0)
  const R = rng(seed)
  const G = {
    seed, R, cfg: opts.cfg || CFG, mic: opts.mic !== false,
    t: 0, acc: 0, power: CFG.power.start, complaints: 0, ended: null, hour: 0,
    view: { mode: 'cam', cam: 1 }, lastCam: 1, watch: { cam: 0, since: 0, pushed: false, broke: false },
    camBroken: [0, 0, 0, 0, 0, 0, 0],
    eq: {
      bc: { on: false, start: 0, cdUntil: 0, area: 0, voiced: 0, loud: 0, needRelease: false },
      door: { on: false, start: 0, cdUntil: 0 },
      lights: { on: false, area: 0, start: 0, cdUntil: 0 },
      office: { on: false, start: 0, cdUntil: 0 },
    },
    voice: { state: 'silent', silentFor: 99, utter: null, lastInput: -99, lastNoMicPenalty: -99 },
    ghosts: [], customers: [], typeCd: {}, nextGhostAt: 0, nextCustAt: 3, officeFreeAt: 0, uid: 1,
    anomalies: [], anomalyNow: null,
    stats: { screams: 0, voices: 0, encountered: new Set(), seen: new Set(), handled: new Set(), repelled: 0, anomaliesSeen: new Set(), lastSeenGhost: null, maxAware: 0 },
    events: [], log: [],
  }
  G.nextGhostAt = R.r(CFG.director.firstAt)
  scheduleAnomalies(G)
  return G
}

const ev = (G, type, data = {}) => { G.events.push({ type, t: G.t, ...data }) }
const pw = G => G.power > 0

// ---------- 入力（UI と bot はこれだけを呼ぶ。クールダウン等は全部ここで確かめる: 仕様14.7） ----------
export function input(G, a) {
  if (G.ended) return false
  const E = G.eq, C = G.cfg.equip
  const touch = () => { G.voice.lastInput = G.t; noMicAction(G) }
  switch (a.type) {
    case 'cam': {
      if (!(a.cam >= 1 && a.cam <= 6)) return false
      if (G.view.mode === 'cam' && G.view.cam === a.cam) return false
      if (a.cam === 6 && !(G.anomalyNow && G.anomalyNow.id === 'A12')) return false
      G.view = { mode: 'cam', cam: a.cam }; if (a.cam <= 5) G.lastCam = a.cam; touch(); ev(G, 'view'); return true
    }
    case 'office': if (G.view.mode === 'office') return false; G.view = { mode: 'office', cam: 0 }; touch(); ev(G, 'view'); return true
    case 'bcStart': {
      if (E.bc.on || E.bc.needRelease || G.t < E.bc.cdUntil || !pw(G)) return false
      const area = G.view.mode === 'cam' && G.view.cam <= 5 ? G.view.cam : G.lastCam
      E.bc.on = true; E.bc.start = G.t; E.bc.area = area; E.bc.voiced = 0; E.bc.loud = 0
      usePower(G, G.cfg.power.broadcast); touch(); ev(G, 'bcStart', { area }); return true
    }
    case 'bcEnd': { if (!E.bc.on) { E.bc.needRelease = false; return false } endBroadcast(G, false); E.bc.needRelease = false; return true }
    case 'door': {
      if (E.door.on) { E.door.on = false; E.door.cdUntil = G.t + C.door.cooldown; touch(); ev(G, 'door', { on: false }); return true }
      // 2026-12-20 本人: 入口ロックは入口が映るカメラ（駐車場・正面入口）を見ている時だけ掛けられる。外すのはどこからでも
      if (G.view.mode !== 'cam' || (G.view.cam !== 1 && G.view.cam !== 2)) return false
      if (G.t < E.door.cdUntil || !pw(G)) return false
      E.door.on = true; E.door.start = G.t; touch(); ev(G, 'door', { on: true }); return true
    }
    case 'lights': {
      if (E.lights.on) { lightsOn(G, 'manual'); touch(); return true }
      const area = G.view.mode === 'cam' ? G.view.cam : 0
      if (area !== 3 && area !== 4) return false
      if (G.t < E.lights.cdUntil || !pw(G)) return false
      E.lights.on = true; E.lights.area = area; E.lights.start = G.t; E.lights.servedArea = 0; usePower(G, G.cfg.power.lights); touch(); ev(G, 'lights', { on: false, area }); return true
    }
    case 'office_lock': {
      if (E.office.on) { E.office.on = false; E.office.cdUntil = G.t + C.office.cooldown; officeUnlocked(G); touch(); ev(G, 'office', { on: false }); return true }
      // 2026-12-20 本人: 監視室ロックは監視室前のカメラを見ている時だけ掛けられる。外すのはどこからでも
      if (G.view.mode !== 'cam' || G.view.cam !== 5) return false
      if (G.t < E.office.cdUntil || !pw(G)) return false
      E.office.on = true; E.office.start = G.t; touch(); ev(G, 'office', { on: true }); return true
    }
  }
  return false
}

// マイクの判定を毎刻み渡す（マイクありのみ）。state: silent / voice / scream
export function setVoice(G, state) {
  if (!G.mic || G.ended) return
  const V = G.voice, prev = V.state
  if (state === prev) return
  V.state = state
  if (G.eq.bc.on) return   // 放送中の声は放送として扱う（仕様10.4）
  if (prev === 'silent' && state !== 'silent') { V.utter = { applied: new Map(), scream: false }; G.stats.voices++; voiceEvent(G, state) }
  else if (state === 'scream' && prev === 'voice') voiceEvent(G, 'scream')
  if (state === 'scream' && V.utter && !V.utter.scream) { V.utter.scream = true; G.stats.screams++; ev(G, 'scream') }
  if (state === 'silent') V.utter = null
}

// 1つの発声の中で、通常発声(+25)と悲鳴(+40)を重ねて足さない（仕様11.1）
function voiceEvent(G, kind) {
  const A = G.cfg.aware, U = G.voice.utter || (G.voice.utter = { applied: new Map(), scream: false })
  for (const g of G.ghosts) {
    const d = danger(G, g); if (!d) continue
    const want = d === 'office' ? A.voiceOffice : kind === 'scream' ? A.screamStare : A.voiceStare
    const done = U.applied.get(g.uid) || 0
    if (want > done) { addAware(G, g, want - done, 'voice'); U.applied.set(g.uid, want) }
  }
}

// マイクなしモード: 危険な場面での操作が「物音」になる（仕様10.8 の「操作を控える」）
function noMicAction(G) {
  if (G.mic) return
  const A = G.cfg.aware
  if (G.t - G.voice.lastNoMicPenalty < A.noMicActionGap) return
  let hit = false
  for (const g of G.ghosts) { const d = danger(G, g); if (d === 'office' || d === 'stare') { addAware(G, g, A.noMicAction, 'noise'); hit = true } }
  if (hit) G.voice.lastNoMicPenalty = G.t
}

// その幽霊にとって今、声が危ないか
export function danger(G, g) {
  if (g.st === 'COOLDOWN' || g.st === 'RETREATING' || g.st === 'INACTIVE') return null
  if (g.type === 'CAMERA_WOMAN') {
    if (g.st === 'FINAL') return 'office'
    if (g.st === 'STARING' && viewing(G, g.cam)) return 'stare'
    return g.aw >= G.cfg.aware.search ? 'search' : null
  }
  if (g.loc === 5 && (OFFICE_STATES.has(g.st) || g.type === 'FAKE_EMPLOYEE')) return 'office'
  if (g.type === 'FAKE_CUSTOMER' && g.revealed && viewing(G, g.loc)) return 'stare'
  if (g.type === 'FACELESS_MAN' && viewing(G, g.loc)) return 'stare'
  return g.aw >= G.cfg.aware.search ? 'search' : null
}

export const viewing = (G, cam) => pw(G) && G.view.mode === 'cam' && G.view.cam === cam && G.t >= G.camBroken[cam]
export const silentNow = G => G.voice.silentFor
function addAware(G, g, n, why) { const before = g.aw; g.aw = Math.max(0, Math.min(100, g.aw + n)); if (n > 0) { g.awWhy = why; if (g.aw >= 100 && before < 100) ev(G, 'located', { ghost: g.type }) } G.stats.maxAware = Math.max(G.stats.maxAware, g.aw) }
function usePower(G, n) { G.power = Math.max(0, G.power - n); if (G.power <= 0) blackout(G) }

// ---------- 進める ----------
export function step(G, dt) {
  if (G.ended) return
  G.acc += Math.min(dt, 0.5)
  const T = G.cfg.shift.tick
  while (G.acc >= T && !G.ended) { G.acc -= T; tick(G, T) }
}

function tick(G, dt) {
  G.t += dt
  // 午前6時: 攻撃より先に判定する（仕様15: 6時までに攻撃が成立していなければクリア）
  if (G.t >= G.cfg.shift.seconds) { G.t = G.cfg.shift.seconds; return end(G, 'win') }
  const h = Math.min(5, Math.floor(G.t / 60)); if (h !== G.hour) { G.hour = h; ev(G, 'hour', { h }) }
  power(G, dt); equipment(G, dt); silence(G, dt); watching(G, dt)
  director(G); customers(G, dt)
  for (const g of G.ghosts) ghost(G, g, dt * (1 + g.aw / G.cfg.aware.speedup), dt)
  G.ghosts = G.ghosts.filter(g => g.st !== 'GONE')
  anomalies(G, dt)
  seeing(G)
}

function power(G, dt) {
  if (!pw(G)) return
  const P = G.cfg.power, E = G.eq
  let use = P.basePerSec * dt
  if (E.door.on) use += P.doorPerSec * dt
  if (E.office.on) use += P.officePerSec * dt
  usePower(G, use)
}

function blackout(G) {
  if (G.blackoutAt) return
  G.blackoutAt = G.t; const E = G.eq
  if (E.bc.on) endBroadcast(G, true)
  if (E.door.on) { E.door.on = false; ev(G, 'door', { on: false, forced: true }) }
  if (E.office.on) { E.office.on = false; ev(G, 'office', { on: false, forced: true }) }
  if (E.lights.on) { E.lights.on = false; ev(G, 'lights', { on: true, area: E.lights.area, forced: true }) }
  G.view = { mode: 'office', cam: 0 }
  ev(G, 'blackout')
}

function equipment(G, dt) {
  const E = G.eq, C = G.cfg.equip
  if (E.bc.on) {
    if (G.mic) { const s = G.voice.state; if (s !== 'silent') E.bc.voiced += dt; if (s === 'scream') E.bc.loud += dt }
    else E.bc.voiced += dt
    if (G.t - E.bc.start >= C.broadcast.max) { endBroadcast(G, true); E.bc.needRelease = true }
  }
  if (E.door.on && G.t - E.door.start >= C.door.max) { E.door.on = false; E.door.cdUntil = G.t + C.door.cooldown; ev(G, 'door', { on: false, forced: true }) }
  if (E.office.on && G.t - E.office.start >= C.office.max) { E.office.on = false; E.office.cdUntil = G.t + C.office.cooldown; officeUnlocked(G, true); ev(G, 'office', { on: false, forced: true }) }
  if (E.lights.on && G.t - E.lights.start >= C.lights.max) lightsOn(G, 'forced')
}

function lightsOn(G, why) {
  const E = G.eq; if (!E.lights.on) return
  const dark = G.t - E.lights.start, area = E.lights.area
  E.lights.on = false; E.lights.cdUntil = G.t + G.cfg.equip.lights.cooldown
  ev(G, 'lights', { on: true, area, forced: why === 'forced' })
  for (const g of G.ghosts) if (g.type === 'WAREHOUSE_SHADOW' && area === 4) shadowLightsBack(G, g)
  for (const c of G.customers) if (c.loc === 3 && area === 3) { c.darkFor = 0; if (c.darkThis >= G.cfg.complaints.disturbMin) c.disturbs++; c.darkThis = 0; if (c.disturbs >= G.cfg.complaints.disturbCount) complain(G, c, 'disturb') }
  void dark
}

// 放送の終わり: 長さと声量で効き目が決まる
function endBroadcast(G, forced) {
  const E = G.eq, B = G.cfg.equip.broadcast, A = G.cfg.aware
  const b = E.bc; b.on = false; b.cdUntil = G.t + B.cooldown
  const held = G.t - b.start
  let valid, loud
  if (G.mic) { valid = b.voiced >= B.validMin; loud = b.loud >= G.cfg.mic.minScream }
  else { valid = held >= B.validMin; loud = held >= B.noMicTooLong }
  const area = b.area
  const res = { area, held, voiced: b.voiced, valid, loud, forced }
  ev(G, 'bcEnd', res)
  if (!pw(G) || !valid) return
  // 客
  for (const c of G.customers) if (c.loc === area && c.phase !== 'gone') {
    c.react = { t: G.t, kind: G.R.pick(['look', 'around', 'freeze', 'wave', 'ignore']) }
    c.bcTimes = c.bcTimes.filter(x => G.t - x < G.cfg.complaints.bcWindow); c.bcTimes.push(G.t)
    if (loud) complain(G, c, 'loud')
    else if (c.bcTimes.length >= G.cfg.complaints.bcCount) complain(G, c, 'noisy')
  }
  // 幽霊
  for (const g of G.ghosts) {
    if (g.st === 'COOLDOWN' || g.st === 'RETREATING') continue
    const here = g.type === 'CAMERA_WOMAN' ? (g.cam === area && (g.st === 'STARING' || g.st === 'WARNING')) : g.loc === area
    if (!here) continue
    g.bcTimes = (g.bcTimes || []).filter(x => G.t - x < 30); g.bcTimes.push(G.t)
    if (g.type === 'FAKE_CUSTOMER' && !g.revealed) { reveal(G, g); continue }
    if (g.type === 'FAKE_EMPLOYEE') { addAware(G, g, A.broadcastAtEmployee, 'broadcast'); continue }
    if (g.type === 'CAMERA_WOMAN') { addAware(G, g, loud ? A.screamStare : A.voiceStare, 'broadcast'); continue }
    if (g.bcTimes.length >= 2) addAware(G, g, A.repeatBroadcast, 'broadcast')
    if (loud) addAware(G, g, A.loudBroadcast, 'broadcast')
  }
}

function silence(G, dt) {
  const V = G.voice
  if (G.mic) { if (V.state === 'silent' && !G.eq.bc.on) V.silentFor += dt; else V.silentFor = 0 }
  else V.silentFor = G.eq.bc.on ? 0 : G.t - V.lastInput
  const A = G.cfg.aware
  for (const g of G.ghosts) {
    const d = danger(G, g)
    if (G.mic && V.state !== 'silent' && !G.eq.bc.on && d) addAware(G, g, A.contPerSec * dt, 'voice')
    else if (!d && V.silentFor > 0.5) g.aw = Math.max(0, g.aw - A.silentDecayPerSec * dt)
  }
}

function watching(G, dt) {
  const W = G.watch, cam = G.view.mode === 'cam' && pw(G) ? G.view.cam : 0
  if (cam !== W.cam || (cam && G.t < G.camBroken[cam])) { W.cam = cam && G.t >= G.camBroken[cam] ? cam : 0; W.since = G.t; W.pushed = false; return }
  if (!cam) return
  const fm = G.ghosts.find(g => g.type === 'FACELESS_MAN' && g.loc === cam && g.st !== 'COOLDOWN' && g.st !== 'RETREATING')
  if (fm && G.t - W.since >= G.cfg.cams.breakAfterWatch) {
    G.camBroken[cam] = G.t + G.cfg.cams.breakFor; ev(G, 'camBreak', { cam })
    W.cam = 0; W.since = G.t
    if (fm.st !== 'BLOCKED') facelessAdvance(G, fm)   // 見えない間に一歩進む
  }
}

// ---------- 出現制御（仕様13） ----------
function director(G) {
  const D = G.cfg.director, t = G.t
  if (t < G.cfg.shift.noGhostBefore || t < G.nextGhostAt) return
  const active = G.ghosts.filter(g => g.st !== 'COOLDOWN').length
  if (active >= D.maxActive[G.hour]) return
  const cand = []
  for (const id of GHOST_IDS) {
    const c = G.cfg.ghosts[id]
    if (t < c.from || (G.typeCd[id] || 0) > t || G.ghosts.some(g => g.type === id)) continue
    if (!fair(G, id)) continue
    cand.push([id, c.weight])
  }
  if (!cand.length) { G.nextGhostAt = t + 2; return }
  spawn(G, G.R.weighted(cand))
  G.nextGhostAt = t + G.R.r(D.gap[G.hour])
}

// 理不尽な組み合わせを出さない（仕様13.1）
function fair(G, id) {
  const D = G.cfg.director, E = G.eq, t = G.t
  const officeBusy = G.ghosts.some(g => g.loc === 5 && OFFICE_STATES.has(g.st)) || G.ghosts.some(g => g.type === 'FAKE_EMPLOYEE')
  if (id === 'WAREHOUSE_SHADOW' && E.lights.cdUntil - t > D.lightsCdMaxForShadow) return false
  if (id === 'FAKE_EMPLOYEE' && (officeBusy || E.office.cdUntil - t > D.officeCdMaxForEmployee || G.officeFreeAt > t + 4)) return false
  if (id === 'CAMERA_WOMAN') {
    if (!pw(G)) return false
    const cam = G.view.mode === 'cam' ? G.view.cam : G.lastCam
    if (G.ghosts.some(g => g.type === 'FACELESS_MAN' && g.loc === cam)) return false
    if (G.t < G.camBroken[cam] || cam > 5) return false
    if (G.ghosts.some(g => g.type === 'FAKE_CUSTOMER' && g.revealed)) return false
  }
  if (id === 'FAKE_CUSTOMER' && G.ghosts.some(g => g.type === 'CAMERA_WOMAN')) return false
  return true
}

export function spawn(G, type, at = {}) {
  const C = G.cfg.ghosts[type], R = G.R
  const g = { uid: G.uid++, type, st: 'SPAWNED', loc: 0, stage: 0, aw: 0, prog: 0, t0: G.t, dur: 0, timer: 0, used: [], cause: null, bcTimes: [] }
  const phase = (st, dur) => { g.st = st; g.t0 = G.t; g.dur = dur; g.timer = dur }
  g.phase = phase
  switch (type) {
    case 'WHITE_WOMAN': g.loc = 1; phase('OBSERVING', R.r(C.stand)); break
    case 'FACELESS_MAN': g.loc = 3; g.stage = 0; g.x = R.range(0.25, 0.75); phase('OBSERVING', R.r(C.move)); break
    case 'FAKE_CUSTOMER': g.kind = R.pick(['salary', 'student', 'night']); g.tell = R.pick(['sameItem', 'pace', 'still']); g.x = R.range(0.2, 0.8)
      if (R() < 0.5) { g.loc = 2; phase('APPROACHING', C.walkIn) } else { g.loc = 3; phase('OBSERVING', R.r(C.shop)) } break
    case 'WAREHOUSE_SHADOW': g.loc = 4; phase('WARNING', C.warn); break
    case 'FAKE_EMPLOYEE': g.loc = 5; phase('WARNING', C.warn); break
    case 'CAMERA_WOMAN': g.cam = at.cam || (G.view.mode === 'cam' ? G.view.cam : G.lastCam); g.loc = g.cam; phase('WARNING', C.warn); break
  }
  if (at.loc) g.loc = at.loc
  G.ghosts.push(g); G.stats.encountered.add(type)
  ev(G, 'spawn', { ghost: type, loc: g.loc, uid: g.uid })
  return g
}

// 2026-12-21 本人「怪異が重なってクールダウンが間に合わない」: 幽霊を追い返したロックが外れたら、冷えるまで次の侵入を始めない
// （扉の前で順番待ちの幽霊がいる間に、ロックが時間切れで外れた時も同じ）
function officeUnlocked(G, forced) {
  const E = G.eq.office
  const waiting = forced && G.ghosts.some(g => g.loc === 5 && (g.st === 'SEARCHING' || g.st === 'OFFICE_APPROACH'))
  if (E.repelled || waiting) { E.repelled = false; G.officeFreeAt = Math.max(G.officeFreeAt, E.cdUntil) }
}
function retreat(G, g, handled = true) {
  if (g.st === 'RETREATING' || g.st === 'COOLDOWN') return
  g.phase('RETREATING', 2.5); g.handledNow = handled
  if (handled) { G.stats.handled.add(g.type); G.stats.repelled++ }
  ev(G, 'repel', { ghost: g.type, loc: g.loc, handled })
  if (OFFICE_STATES.has(g.prevSt || '') || g.loc === 5) { G.officeFreeAt = Math.max(G.officeFreeAt, G.t + G.cfg.director.officeQueueGap); if (G.eq.office.on) G.eq.office.repelled = true }
}

function toOffice(G, g, corridor) {
  if (OFFICE_STATES.has(g.st) || g.st === 'ATTACKING') return
  g.loc = 5; g.phase('OFFICE_APPROACH', corridor); ev(G, 'footsteps', { ghost: g.type })
}

function startOfficeAttempt(G, g) {
  const busy = G.ghosts.some(o => o !== g && o.loc === 5 && (o.st === 'ATTEMPTING_ENTRY' || o.st === 'BLOCKED'))
  if (busy || G.officeFreeAt > G.t) { g.phase('SEARCHING', 1); return }
  const O = G.cfg.ghosts[g.type].office

  let win = O.window; if (g.aw >= 100) win *= G.cfg.aware.locateWindowMul
  g.phase('ATTEMPTING_ENTRY', win); g.prog = 0; g.attemptStart = G.t
  ev(G, g.type === 'FAKE_EMPLOYEE' ? 'knock' : 'doorknob', { ghost: g.type })
}

// 監視室の前での最終防衛（全員共通の形。条件は幽霊ごと）
function officeAttempt(G, g, dt) {
  const O = G.cfg.ghosts[g.type].office, locked = G.eq.office.on
  const ok = locked && (!O.silence || G.voice.silentFor > 0) && (!O.needReveal || g.revealed)
  if (ok) g.prog += dt; else g.prog = 0
  if (O.silence && locked && G.voice.silentFor <= 0) g.prog = 0
  if (g.prog >= O.need) { g.prevSt = g.st; return retreat(G, g) }
  if (locked) { if (g.st !== 'BLOCKED') { g.st = 'BLOCKED'; ev(G, 'blocked', { ghost: g.type }) } return }
  if (g.st === 'BLOCKED') { g.st = 'ATTEMPTING_ENTRY'; g.timer = Math.min(g.timer, 1.5) }
  g.timer -= dt
  if (g.aw >= 100 && !g.locatedCut) { g.locatedCut = true; g.timer = Math.min(g.timer, O.window * G.cfg.aware.locateWindowMul) }
  if (g.timer <= 0) attack(G, g)
}

function attack(G, g) {
  g.st = 'ATTACKING'; G.stats.lastSeenGhost = g.type
  end(G, 'dead', g.type, g.aw >= 80 && (g.awWhy === 'voice' || g.awWhy === 'noise' || g.awWhy === 'broadcast') ? 'heard' : null)
}

function ghost(G, g, dt, rdt) {
  const C = G.cfg.ghosts[g.type], R = G.R
  if (g.st === 'RETREATING') { g.timer -= rdt; if (g.timer <= 0) { g.st = 'GONE'; G.typeCd[g.type] = G.t + R.r(G.cfg.respawnCooldown); ev(G, 'gone', { ghost: g.type }) } return }
  if (g.st === 'SEARCHING' && g.loc === 5) { g.timer -= rdt; if (g.timer <= 0) startOfficeAttempt(G, g); return }
  if (g.loc === 5 && (g.st === 'ATTEMPTING_ENTRY' || g.st === 'BLOCKED')) return officeAttempt(G, g, rdt)
  if (g.st === 'OFFICE_APPROACH' && g.type === 'FACELESS_MAN') return faceless(G, g, dt, C)
  if (g.st === 'OFFICE_APPROACH') { g.timer -= dt; if (g.timer <= 0) startOfficeAttempt(G, g); return }
  // 察知度 80 以上: 店の中の幽霊は監視室へ向かう（仕様11.2）
  if (g.aw >= G.cfg.aware.approach && g.loc >= 3 && g.loc !== 5 && g.type !== 'CAMERA_WOMAN') return toOffice(G, g, C.corridor || 4)
  switch (g.type) {
    case 'WHITE_WOMAN': return whiteWoman(G, g, dt, C)
    case 'FACELESS_MAN': return faceless(G, g, dt, C)
    case 'FAKE_CUSTOMER': return fakeCustomer(G, g, dt, C)
    case 'WAREHOUSE_SHADOW': return shadow(G, g, dt, C)
    case 'FAKE_EMPLOYEE': if (g.st === 'WARNING') { if (!g.stepsSent) { g.stepsSent = true; ev(G, 'footsteps', { ghost: g.type }) } g.timer -= dt; if (g.timer <= 0) startOfficeAttempt(G, g) } return
    case 'CAMERA_WOMAN': return cameraWoman(G, g, dt, C, rdt)
  }
}

// 6.1 白い服の女: 入店を試みる瞬間に入口を施錠、4秒続けて阻止
function whiteWoman(G, g, dt, C) {
  const door = G.eq.door.on
  if (g.loc === 1) {
    g.timer -= dt
    if (g.timer > 0) return
    if (g.st === 'OBSERVING') return g.phase('APPROACHING', G.R.r(C.walk))
    g.loc = 2; g.warnAt = G.t; g.phase('WARNING', C.faceUp); ev(G, 'faceUp', { ghost: g.type }); return
  }
  if (g.loc === 2) {
    // 2026-12-24 本人「ロックしても絶対後から入ってくる」: 顔を上げた（合図）後の施錠は早すぎにしない。早すぎは入口に着く前から閉めていた時だけ
    if (g.st === 'WARNING') { g.timer -= dt; if (g.timer <= 0) { if (door && G.eq.door.start < g.warnAt) { g.phase('WAITING', 0); g.early = true } else { g.phase('ATTEMPTING_ENTRY', C.attempt); g.prog = 0; ev(G, 'doorTry', { ghost: g.type }) } } return }
    // 早すぎる施錠: 開くのを待ち、入口ロックがまた使えるようになってから改めて開けようとする（前は開いた0.4秒後に入り、再使用待ちで防げなかった）
    if (g.st === 'WAITING') { if (!door) { const at = Math.max(G.t, G.eq.door.cdUntil) + 0.5; g.retryAt = g.retryAt || at; if (G.t >= g.retryAt) { g.retryAt = 0; g.phase('ATTEMPTING_ENTRY', C.attempt); g.prog = 0; ev(G, 'doorTry', { ghost: g.type }) } } else g.retryAt = 0; return }
    if (g.st === 'ATTEMPTING_ENTRY') {
      if (door) { g.prog += dt; if (g.prog >= C.blockNeed) return retreat(G, g); return }
      if (g.prog > 0) return wwEnter(G, g, C)   // 途中で開けた
      g.timer -= dt; if (g.timer <= 0) wwEnter(G, g, C)
    }
    return
  }
  if (g.loc === 3) { g.timer -= dt; if (g.timer <= 0) toOffice(G, g, C.corridor) }
}
function wwEnter(G, g, C) { g.loc = 3; g.phase('APPROACHING', G.R.r(C.insideWalk)); ev(G, 'ghostEnter', { ghost: g.type }) }

// 6.2 顔のない男: 見られている間は動かない。3秒見ると一段下がる。8秒見るとカメラが壊れる
function faceless(G, g, dt, C) {
  if (g.st === 'BLOCKED') { g.timer -= dt; if (g.timer <= 0) { g.phase('OBSERVING', G.R.r(C.move)) } return }
  const watched = viewing(G, g.loc)
  if (watched) {
    if (!G.watch.pushed && G.t - G.watch.since >= C.watchNeed) {
      G.watch.pushed = true; G.stats.handled.add(g.type); G.stats.repelled++
      if (g.loc === 5) { g.loc = 3; g.stage = 2; g.phase('OBSERVING', G.R.r(C.move)) }
      else if (g.stage > 0) { g.stage--; g.phase('OBSERVING', G.R.r(C.move)) }
      else g.phase('BLOCKED', C.freezeFor)
      ev(G, 'repel', { ghost: g.type, loc: g.loc, handled: true, step: true })
    }
    return
  }
  g.timer -= dt
  if (g.timer <= 0) facelessAdvance(G, g)
}
function facelessAdvance(G, g) {
  const C = G.cfg.ghosts.FACELESS_MAN
  if (g.loc === 3 && g.stage < 2) { g.stage++; g.phase('APPROACHING', G.R.r(C.move)); ev(G, 'ghostMove', { ghost: g.type, stage: g.stage }) }
  else if (g.loc === 3) { g.stage = 3; g.loc = 5; g.phase('OFFICE_APPROACH', G.R.r(C.move)); ev(G, 'ghostMove', { ghost: g.type, stage: 3 }) }
  else if (g.loc === 5 && g.st === 'OFFICE_APPROACH') startOfficeAttempt(G, g)
}

// 6.3 偽物の客: 放送で反応を見て、異常なら8秒以内に売場を消灯
function fakeCustomer(G, g, dt, C) {
  if (g.loc === 2) { g.timer -= dt; if (g.timer <= 0) { g.loc = 3; g.phase(g.revealed ? 'WARNING' : 'OBSERVING', g.revealed ? g.timer + C.revealWindow : G.R.r(C.shop)) } return }
  if (g.loc !== 3) return
  if (g.revealed) {
    const L = G.eq.lights
    if (L.on && L.area === 3 && G.t - L.start >= C.lightsNeed) { L.servedArea = 3; return retreat(G, g) }
    if (lightsBusy(G, 3)) return   // 2026-12-21 照明が倉庫で使用中・冷却中の間は期限を進めない
    g.timer -= dt
    if (g.timer <= 0) toOffice(G, g, C.rushAfterWindow)
    return
  }
  g.timer -= dt
  if (g.timer <= 0) toOffice(G, g, C.corridor)
}
function reveal(G, g) {
  const C = G.cfg.ghosts.FAKE_CUSTOMER
  g.revealed = true; g.reaction = G.R.pick(['camera', 'neck', 'freeze', 'mimic', 'rush'])
  if (g.loc === 3 || g.loc === 2) { g.loc = 3; g.phase('WARNING', C.revealWindow) }
  ev(G, 'reveal', { ghost: g.type, reaction: g.reaction, loc: g.loc })
}

// 6.4 倉庫の黒い影: 見えてから 2〜4秒 消して戻すと下がる。6秒以上暗いと逆に近づく
function shadow(G, g, dt, C) {
  const L = G.eq.lights, dark = L.on && L.area === 4
  if (g.st === 'WARNING') { g.timer -= dt; if (!g.flick) { g.flick = true; ev(G, 'flicker', { cam: 4 }) } if (g.timer <= 0) { g.phase('APPROACHING', G.R.r(C.step)); g.visibleAt = G.t; ev(G, 'shadowShow') } return }
  if (dark) {
    const since = Math.max(L.start, g.visibleAt)
    if (G.t - since >= C.darkBad && !g.usedDark) { g.usedDark = true; g.stage++; g.timer = Math.min(g.timer, 2); ev(G, 'ghostMove', { ghost: g.type, stage: g.stage, dark: true }) }
  } else g.usedDark = false
  if (g.st === 'APPROACHING' && lightsBusy(G, 4)) return   // 2026-12-21 照明が売場で使用中・冷却中の間は近づかない
  g.timer -= dt
  if (g.timer <= 0) { g.stage++; if (g.stage <= 2) { g.phase('APPROACHING', G.R.r(C.step)); ev(G, 'ghostMove', { ghost: g.type, stage: g.stage }) } }
  if (g.stage > 2) toOffice(G, g, C.corridor)
}
// 照明が今その場所のために使えない（別の場所で消灯中か、再使用待ち）
// （連打で止められないよう、照明を最後に使った場所に、照明の要る別の幽霊がいる時だけ）
function lightsBusy(G, area) {
  const L = G.eq.lights, other = area === 3 ? 4 : 3
  if (L.on ? L.area !== other : !(G.t < L.cdUntil && L.area === other)) return false
  return G.ghosts.some(g => other === 4 ? g.type === 'WAREHOUSE_SHADOW' && g.loc === 4 && g.st !== 'WARNING'
                                         : g.type === 'FAKE_CUSTOMER' && g.loc === 3 && g.revealed)
    || L.servedArea === other   // 直前にその幽霊を照明で追い返した（再使用待ちの間）
}
function shadowLightsBack(G, g) {
  if (g.loc !== 4 || g.st !== 'APPROACHING') return
  const C = G.cfg.ghosts.WAREHOUSE_SHADOW, L = G.eq.lights
  const d = G.t - Math.max(L.start, g.visibleAt)
  if (d >= C.darkMin && d <= C.darkMax) { L.servedArea = 4; retreat(G, g) }
}

// 6.6 カメラの中の女: 別の画面へ切り替えて5秒黙る。見続けると気づかれる
function cameraWoman(G, g, dt, C, rdt) {
  if (!pw(G)) { g.st = 'GONE'; G.typeCd[g.type] = G.t + 30; return }
  if (g.st === 'FINAL') {
    // 2026-12-20 監視室の画面を選べなくしたので、その女の映るカメラ以外を見て黙っていれば良い
    const ok = !(G.view.mode === 'cam' && G.view.cam === g.cam) && G.voice.silentFor > 0
    if (ok) g.prog += rdt; else g.prog = 0
    if (g.prog >= C.final.need) return retreat(G, g)
    g.timer -= rdt; if (g.timer <= 0) attack(G, g)
    return
  }
  if (g.aw >= G.cfg.aware.approach) { g.phase('FINAL', C.final.window); g.prog = 0; ev(G, 'cwFinal'); return }
  const looking = viewing(G, g.cam)
  if (g.st === 'WARNING') { g.timer -= dt; if (g.timer <= 0) { g.phase('STARING', C.stare); ev(G, 'scare', { cam: g.cam }) } return }
  if (g.st === 'STARING') {
    if (looking) { addAware(G, g, C.gazePerSec * rdt, 'gaze'); g.away = 0 }
    else if (G.voice.silentFor > 0) { g.away = (g.away || 0) + rdt; if (g.away >= C.leaveSilence) return retreat(G, g) }
    else g.away = 0
    g.timer -= rdt
    if (g.timer <= 0) retreat(G, g, false)
  }
}

// ---------- 一般客（仕様8） ----------
function customers(G, dt) {
  const K = G.cfg.customers, R = G.R
  if (G.t >= G.nextCustAt) {
    G.nextCustAt = G.t + R.r(K.gap[G.hour])
    if (G.customers.filter(c => c.loc >= 2).length < K.maxInStore) {
      let kind = R.weighted(K.kinds)
      if (kind === 'manager' && G.managerCame) kind = 'salary'
      if (kind === 'manager') G.managerCame = true
      G.customers.push({ id: G.uid++, kind, loc: 1, phase: 'in', t0: G.t, dur: R.r(K.walkLot), x: R.range(0.15, 0.85), wait: 0, waitedComplaint: false, bcTimes: [], disturbs: 0, darkFor: 0, darkThis: 0, cdUntil: 0, react: null, seed: R() })
    }
  }
  const door = G.eq.door.on, L = G.eq.lights
  for (const c of G.customers) {
    const el = G.t - c.t0
    if (el < 0) continue
    if (c.phase === 'in' && c.loc === 1 && el >= c.dur) { c.loc = 2; c.phase = 'door'; c.t0 = G.t; c.dur = K.enter }
    else if (c.phase === 'door') {
      if (door) {
        c.wait += dt; c.t0 = G.t   // ドアの前で止まる
        if (c.wait >= G.cfg.complaints.doorWait && !c.waitedComplaint) { c.waitedComplaint = true; complain(G, c, c.kind === 'manager' ? 'manager' : 'door') }
        if (c.wait >= K.leaveAfterWait) { c.phase = 'leave'; c.loc = 1; c.t0 = G.t; c.dur = K.exitLot }
      } else if (el >= c.dur) { c.loc = 3; c.phase = 'shop'; c.t0 = G.t; c.dur = R.r(c.kind === 'half' ? K.halfShop : K.shop); ev(G, 'custEnter', { kind: c.kind }) }
      else if (el < dt * 1.5) ev(G, 'autodoor')
    } else if (c.phase === 'shop') {
      if (L.on && L.area === 3) { c.darkFor += dt; c.darkThis += dt; if (c.darkFor >= G.cfg.complaints.darkLong) { c.darkFor = -999; complain(G, c, 'dark') } }
      if (el >= c.dur) { c.phase = 'out'; c.loc = 2; c.t0 = G.t; c.dur = K.enter; ev(G, 'scanOut') }
    } else if (c.phase === 'out') {
      if (door) { c.wait += dt; c.t0 = G.t; if (c.wait >= G.cfg.complaints.doorWait && !c.waitedComplaint) { c.waitedComplaint = true; complain(G, c, 'door') } }
      else if (el >= c.dur) { c.loc = 1; c.phase = 'leave'; c.t0 = G.t; c.dur = K.exitLot; ev(G, 'autodoor') }
    } else if (c.phase === 'leave' && el >= c.dur) c.phase = 'gone'
  }
  G.customers = G.customers.filter(c => c.phase !== 'gone')
}

// ---------- クレーム（仕様9） ----------
function complain(G, c, kind) {
  const K = G.cfg.complaints
  if (G.t < c.cdUntil || G.t - (G.lastComplaintAt ?? -99) < K.globalGap || G.ended) return false
  c.cdUntil = G.t + K.perCustomerCd; G.lastComplaintAt = G.t
  G.complaints++
  ev(G, 'complaint', { kind, n: G.complaints, cust: c.kind })
  if (G.complaints === K.warnAt) ev(G, 'managerWarn')
  if (G.complaints >= K.max) end(G, 'fired', 'FIRED')
  return true
}

// ---------- 特殊怪奇現象（仕様17: 一晩ごとに抽選。毎フレームは引かない） ----------
function scheduleAnomalies(G) {
  const R = G.R, W = G.cfg.anomalyWindow, list = []
  for (const a of G.cfg.anomalies) if (R() < a.p) list.push({ ...a, at: R.range(W[0], W[1]) })
  list.sort((a, b) => a.at - b.at)
  for (let i = 1; i < list.length; i++) if (list[i].at - list[i - 1].at < G.cfg.anomalyGap) list[i].at = list[i - 1].at + G.cfg.anomalyGap
  G.anomalies = list.filter(a => a.at < W[1] + 10)
}
function anomalies(G) {
  const a = G.anomalyNow
  if (a && G.t >= a.at + a.dur) { G.anomalyNow = null; ev(G, 'anomalyEnd', { id: a.id }) }
  if (!G.anomalyNow && G.anomalies.length && G.t >= G.anomalies[0].at) {
    const n = G.anomalies.shift()
    if (n.needVoice && !G.hasVoice) return
    G.anomalyNow = n; ev(G, 'anomaly', { id: n.id, cam: n.cam })
    if (n.id === 'A08') { const x = G.R.range(0.3, 0.7); for (let i = 0; i < 3; i++) G.customers.push({ id: G.uid++, kind: 'night', loc: 1, phase: 'in', t0: G.t + i * 3.5, dur: 6, x, wait: 0, waitedComplaint: true, bcTimes: [], disturbs: 0, darkFor: -999, darkThis: 0, cdUntil: 1e9, react: null, seed: 0.37, twin: true }) }
  }
}

// プレイヤーが「見た」物を記録（図鑑は見た物だけ: 仕様18.1）
function seeing(G) {
  if (!pw(G)) return
  const S = G.stats, cam = G.view.mode === 'cam' && G.t >= G.camBroken[G.view.cam] ? G.view.cam : 0
  for (const g of G.ghosts) {
    if (g.st === 'GONE') continue
    let vis = false
    if (g.type === 'CAMERA_WOMAN') vis = cam === g.cam && (g.st === 'STARING' || g.st === 'FINAL')
    else if (g.type === 'FAKE_CUSTOMER') vis = cam === g.loc && g.revealed
    else if (g.type === 'WAREHOUSE_SHADOW') vis = cam === 4 && g.loc === 4 && g.st !== 'WARNING'
    else if (g.type === 'FAKE_EMPLOYEE') vis = (cam === 5 || G.view.mode === 'office') && g.st !== 'WARNING'
    else vis = cam === g.loc || (G.view.mode === 'office' && g.loc === 5 && (g.st === 'ATTEMPTING_ENTRY' || g.st === 'BLOCKED'))
    if (vis) { if (!S.seen.has(g.type)) ev(G, 'seen', { ghost: g.type }); S.seen.add(g.type); S.lastSeenGhost = g.type; g.seenAt = G.t }
  }
  const a = G.anomalyNow
  if (a && !S.anomaliesSeen.has(a.id)) {
    const ok = a.audible || (a.cam === 0 && G.view.mode === 'cam') || cam === a.cam
    if (ok) { S.anomaliesSeen.add(a.id); ev(G, 'anomalySeen', { id: a.id }) }
  }
}

// ---------- 終わり（1回だけ: 仕様15） ----------
function end(G, kind, cause = null, how = null) {
  if (G.ended) return
  G.ended = { kind, cause, how, t: G.t }
  const E = G.eq; E.bc.on = false; E.door.on = false; E.office.on = false; E.lights.on = false
  if (kind === 'dead') { G.stats.lastSeenGhost = cause }
  ev(G, 'end', { kind, cause, how })
}

// 表示用: 時刻（ゲーム内）
export const clock = t => { const m = Math.floor(Math.min(t, 360)); return { h: Math.floor(m / 60), m: m % 60 } }
export const remaining = (G, k) => {
  const E = G.eq[k], C = G.cfg.equip[k === 'bc' ? 'broadcast' : k]
  if (E.on) return { on: true, left: Math.max(0, C.max - (G.t - E.start)), cd: 0 }
  return { on: false, left: 0, cd: Math.max(0, E.cdUntil - G.t) }
}
