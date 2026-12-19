// 検査用の遊び手。sim.mjs（Node）と verify（ブラウザの dbg.bot）で使う。
// 単純攻略8種（仕様26）＋ 正しく対処する人（反応0.6〜1.2秒）＋ 初めての人（説明だけ知っている・反応1.5〜3秒・叫ぶ）
import { input, setVoice, rng, viewing } from './core.js'

const ATT = g => g.loc === 5 && (g.st === 'ATTEMPTING_ENTRY' || g.st === 'BLOCKED')

export function makeBot(kind, seed = 1) {
  const R = rng(seed * 7919 + 13), M = { kind, R, seen: {}, next: 0, bcEndAt: 0, lightsEndAt: 0, lastCamSwitch: 0, camI: 0, voiceUntil: 0, plan: {}, scream: 0 }
  const delay = kind === 'novice' ? () => R.range(1.5, 3) : () => R.range(0.6, 1.2)
  // 条件が続いて「気づく」まで待つ（人の反応の遅れ）
  M.noticed = (G, key, cond) => {
    if (!cond) { delete M.seen[key]; return false }
    if (M.seen[key] == null) M.seen[key] = G.t + delay()
    return G.t >= M.seen[key]
  }
  M.run = (G, dt) => BOTS[kind](G, M, dt)
  return M
}

const say = (G, M, on) => { if (G.mic) setVoice(G, on ? 'voice' : 'silent') }
function holdBroadcast(G, M, sec, area) {
  if (area && (G.view.mode !== 'cam' || G.view.cam !== area)) input(G, { type: 'cam', cam: area })
  if (input(G, { type: 'bcStart' })) { M.bcEndAt = G.t + sec; say(G, M, true) }
}
function bcTick(G, M) { if (G.eq.bc.on && G.t >= M.bcEndAt) { input(G, { type: 'bcEnd' }); say(G, M, false) } else if (!G.eq.bc.on && G.mic && G.voice.state !== 'silent' && G.t > M.voiceUntil) say(G, M, false) }
function patrol(G, M, every, order = [1, 2, 3, 4, 5]) {
  if (G.t - M.lastCamSwitch < every) return
  M.camI = (M.camI + 1) % order.length; input(G, { type: 'cam', cam: order[M.camI] }); M.lastCamSwitch = G.t
}

// 2026-12-20 監視室の画面を選べなくした・ロックはそのカメラでしか掛けられない: 人と同じく先にカメラを切り替える
const camTo = (G, c) => { if (G.view.mode !== 'cam' || G.view.cam !== c) input(G, { type: 'cam', cam: c }) }
const lookAway = (G, cw) => camTo(G, cw.cam === 1 ? 2 : 1)
const lockDoor = G => { if (G.view.mode !== 'cam' || (G.view.cam !== 1 && G.view.cam !== 2)) input(G, { type: 'cam', cam: 2 }); return input(G, { type: 'door' }) }
const lockOffice = G => { camTo(G, 5); return input(G, { type: 'office_lock' }) }

const BOTS = {
  idle() {},
  doorSpam(G) { if (!G.eq.door.on) lockDoor(G) },
  officeSpam(G) { if (!G.eq.office.on) lockOffice(G) },
  bcSpam(G, M) { bcTick(G, M); if (!G.eq.bc.on) holdBroadcast(G, M, 3, 3) },
  lightSpam(G, M) {
    if (G.eq.lights.on) return
    const cam = G.t % 30 < 15 ? 3 : 4
    if (G.view.cam !== cam) input(G, { type: 'cam', cam })
    input(G, { type: 'lights' })
  },
  oneCam(G) { if (G.view.mode !== 'cam' || G.view.cam !== 3) input(G, { type: 'cam', cam: 3 }) },
  holdAll(G, M) {
    if (!M.held) { M.held = input(G, { type: 'bcStart' }); if (M.held) say(G, M, true) }
    if (G.t - (M.mash || 0) >= 0.1) { M.mash = G.t; lockDoor(G); lockOffice(G); input(G, { type: 'cam', cam: 3 }); input(G, { type: 'lights' }); input(G, { type: 'bcStart' }) }
  },
  silent(G, M, dt) { smart(G, M, dt, { noBroadcast: true }) },
  correct(G, M, dt) { smart(G, M, dt, {}) },
  novice(G, M, dt) { novice(G, M, dt) },
}

// 正しい対処を知っている人。見えている物だけで決めるわけではない（幽霊の状態を知っている）が、反応は遅らせる
function smart(G, M, dt, o) {
  bcTick(G, M)
  const E = G.eq, gh = G.ghosts, find = t => gh.find(g => g.type === t && g.st !== 'RETREATING' && g.st !== 'GONE')
  const cw = find('CAMERA_WOMAN'), fe = find('FAKE_EMPLOYEE'), ww = find('WHITE_WOMAN'), fm = find('FACELESS_MAN'), fc = find('FAKE_CUSTOMER'), sh = find('WAREHOUSE_SHADOW')
  const atOffice = gh.find(g => ATT(g) || (g.loc === 5 && g.st === 'OFFICE_APPROACH' && g.timer < 1.5))
  // 1. カメラの中の女: 見ていたら離れて黙る
  if (cw && (cw.st === 'FINAL')) { if (M.noticed(G, 'cwF', true) && G.view.mode === 'cam' && G.view.cam === cw.cam) lookAway(G, cw); return }
  if (cw && (cw.st === 'WARNING' || cw.st === 'STARING') && viewing(G, cw.cam)) { if (M.noticed(G, 'cw', true)) { lookAway(G, cw); M.avoid = cw.cam } return }
  // 2. 監視室の前: 施錠（偽物の客は先に放送で確かめる）
  const needLock = atOffice && !(atOffice.type === 'FAKE_CUSTOMER' && !atOffice.revealed)
  if (atOffice && atOffice.type === 'FAKE_CUSTOMER' && !atOffice.revealed && !o.noBroadcast && !E.bc.on) {
    if (M.noticed(G, 'fcO', true)) holdBroadcast(G, M, 2.2, 5)
  }
  if (M.noticed(G, 'off', !!needLock) && !E.office.on) lockOffice(G)
  if (!atOffice && E.office.on && M.noticed(G, 'offU', !gh.some(g => g.loc === 5 && g.st !== 'RETREATING'))) input(G, { type: 'office_lock' })
  if (atOffice && (atOffice.type === 'FAKE_EMPLOYEE' || G.cfg.ghosts[atOffice.type].office?.silence)) { if (E.bc.on) { input(G, { type: 'bcEnd' }); say(G, M, false) } return }
  if (fe && fe.st === 'WARNING') return   // 足音: 黙って待つ
  // 3. 白い服の女: 入店しようとした瞬間に入口を施錠
  if (ww && ww.loc === 2) {
    if (G.view.cam !== 2 && M.noticed(G, 'ww2', true)) input(G, { type: 'cam', cam: 2 })
    if (ww.st === 'ATTEMPTING_ENTRY' && !E.door.on && M.noticed(G, 'wwA', true)) lockDoor(G)
    if (E.door.on) return
  }
  if (E.door.on && (!ww || ww.loc !== 2) && M.noticed(G, 'doorU', true)) input(G, { type: 'door' })
  // 4. 倉庫の影: 見えたら3秒消して戻す
  if (E.lights.on && E.lights.area === 4 && G.t >= M.lightsEndAt) input(G, { type: 'lights' })
  if (E.lights.on && E.lights.area === 3 && G.t >= M.lightsEndAt) input(G, { type: 'lights' })
  if (sh && sh.loc === 4 && sh.st === 'APPROACHING' && !E.lights.on && G.t >= E.lights.cdUntil && M.noticed(G, 'sh', true)) {
    if (G.view.cam !== 4) input(G, { type: 'cam', cam: 4 })
    if (input(G, { type: 'lights' })) M.lightsEndAt = G.t + 3
    return
  }
  // 5. 偽物の客: 放送で確かめて、反応したら売場を消す
  if (fc && fc.revealed && fc.loc === 3 && !E.lights.on && M.noticed(G, 'fcR', true)) {
    if (G.view.cam !== 3) input(G, { type: 'cam', cam: 3 })
    if (input(G, { type: 'lights' })) M.lightsEndAt = G.t + 1.3
    return
  }
  if (!o.noBroadcast && fc && !fc.revealed && fc.loc === 3 && !E.bc.on && G.t >= E.bc.cdUntil && M.noticed(G, 'fc', true)) { holdBroadcast(G, M, 2.4, 3); return }
  if (E.bc.on) return
  // 6. 顔のない男: 近づいていたら3秒強見る
  if (fm && (fm.stage >= 1 || fm.loc === 5) && fm.st !== 'BLOCKED') {
    const cam = fm.loc
    if (G.view.mode !== 'cam' || G.view.cam !== cam) { if (M.noticed(G, 'fm', true) && G.t >= G.camBroken[cam]) { input(G, { type: 'cam', cam }); M.fmUntil = G.t + 3.6; M.lastCamSwitch = G.t } return }
    if (G.t < (M.fmUntil || 0)) return
  }
  // 7. 見回り（カメラの中の女がいた画面は避ける）
  const order = [1, 2, 3, 4, 5].filter(c => c !== M.avoid || !cw)
  patrol(G, M, 2.2, order)
}

// 初めての人: 開始前の説明だけ知っている。遅い・迷う・叫ぶ
function novice(G, M, dt) {
  bcTick(G, M)
  const E = G.eq, R = M.R, gh = G.ghosts, find = t => gh.find(g => g.type === t && g.st !== 'RETREATING' && g.st !== 'GONE')
  const cw = find('CAMERA_WOMAN'), ww = find('WHITE_WOMAN'), fc = find('FAKE_CUSTOMER'), sh = find('WAREHOUSE_SHADOW')
  const view = G.view.mode === 'cam' ? G.view.cam : 0
  // 驚くと声が出る
  if (cw && cw.st === 'STARING' && viewing(G, cw.cam) && !M.plan.cwReact) M.plan.cwReact = R() < 0.4 ? 'scream' : R() < 0.5 ? 'stare' : 'leave'
  if (M.plan.cwReact === 'scream' && G.mic && !M.screamed) { M.screamed = true; setVoice(G, 'scream'); M.voiceUntil = G.t + 0.8 }
  if (M.plan.cwReact && cw && viewing(G, cw.cam) && M.noticed(G, 'cwLeave', true) && (M.plan.cwReact !== 'stare' || G.t - cw.t0 > 4)) lookAway(G, cw)
  if (!cw) { M.plan.cwReact = null; M.screamed = false }
  if (cw && cw.st === 'FINAL' && M.noticed(G, 'cwF', true) && view === cw.cam && R() < 0.02) lookAway(G, cw)
  // 監視室の前の気配: 遅れて施錠。たまに「誰？」と返事をする
  const at = gh.find(ATT)
  if (at && M.noticed(G, 'off', true) && !E.office.on) { lockOffice(G); if (G.mic && R() < 0.35) { setVoice(G, 'voice'); M.voiceUntil = G.t + 1.2 } }
  if (E.office.on && !at && M.noticed(G, 'offU', true)) input(G, { type: 'office_lock' })
  // 白い服の女: 見えたら施錠（早すぎることが多い）
  if (ww && view === ww.loc && ww.loc <= 2 && !E.door.on && M.noticed(G, 'ww', true)) { if (ww.loc === 2 || R() < 0.01) lockDoor(G) }
  if (E.door.on && M.noticed(G, 'doorU', !ww || ww.loc !== 2) && R() < 0.05) input(G, { type: 'door' })
  // 倉庫の影: 消すが戻すのが遅い
  if (sh && view === 4 && sh.st === 'APPROACHING' && !E.lights.on && M.noticed(G, 'sh', true)) { if (input(G, { type: 'lights' })) M.lightsEndAt = G.t + R.range(1, 7) }
  if (E.lights.on && G.t >= M.lightsEndAt) input(G, { type: 'lights' })
  // 売場で気になる客に放送してみる。反応が分かれば消灯
  if (view === 3 && !E.bc.on && G.t >= E.bc.cdUntil && G.customers.some(c => c.loc === 3) && R() < 0.012) holdBroadcast(G, M, R.range(1, 4), 3)
  if (fc && fc.revealed && view === 3 && M.noticed(G, 'fcR', true) && !E.lights.on && R() < 0.15) { if (input(G, { type: 'lights' })) M.lightsEndAt = G.t + R.range(0.6, 4) }
  if (G.mic && G.t > M.voiceUntil && G.voice.state !== 'silent' && !E.bc.on) setVoice(G, 'silent')
  // 見回りは気まぐれ
  if (G.t - M.lastCamSwitch > (M.nextSw || 3)) { M.nextSw = R.range(1.5, 6); M.lastCamSwitch = G.t; const c = 1 + Math.floor(R() * 5); input(G, { type: 'cam', cam: c }) }
}
