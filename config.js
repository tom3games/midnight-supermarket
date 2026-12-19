// 深夜スーパーの数値は全部ここ（仕様28章: コードに散らさない）。sim.mjs もこれを読む。
// 秒はすべて現実の秒（ゲーム内では1秒＝1分）。
export const CFG = {
  saveVersion: 1,
  shift: { seconds: 360, tick: 0.05, noGhostBefore: 30 },

  power: { start: 100, basePerSec: 0.10, broadcast: 2, doorPerSec: 0.5, lights: 2, officePerSec: 0.8 },

  equip: {
    // 放送: 押している間だけ・最長5秒・再使用12秒・1回2%
    broadcast: { max: 5, cooldown: 12, validMin: 1.5, recMin: 2, recMax: 4, noMicTooLong: 4.5 },
    door: { max: 15, cooldown: 8 },
    lights: { max: 8, cooldown: 15 },
    office: { max: 10, cooldown: 15 },
  },

  cams: { breakAfterWatch: 8, breakFor: 5 },

  // 察知度（幽霊ごと 0〜100）
  aware: {
    repeatBroadcast: 15, voiceStare: 25, screamStare: 40, voiceOffice: 50, contPerSec: 10, silentDecayPerSec: 2,
    loudBroadcast: 15, broadcastAtEmployee: 25, noMicAction: 15, noMicActionGap: 1.0,
    wary: 30, search: 60, approach: 80, locate: 100,
    speedup: 100,          // 察知度 a の時、幽霊の時計は (1 + a/speedup) 倍で進む
    locateWindowMul: 0.6,  // 100 の時、監視室の侵入試行の猶予を縮める
  },

  ghosts: {
    WHITE_WOMAN:   { from: 45,  weight: 3, stand: [8, 13], walk: [6, 9], faceUp: 2, attempt: 3, blockNeed: 4, insideWalk: [8, 12], corridor: 4,
                     office: { window: 6, need: 4, silence: true } },
    FACELESS_MAN:  { from: 120, weight: 3, move: [8, 11], watchNeed: 3, freezeFor: 18, corridor: 3,
                     office: { window: 5, need: 3, silence: false } },
    FAKE_CUSTOMER: { from: 120, weight: 3, walkIn: 4, shop: [35, 55], revealWindow: 8, lightsNeed: 1.0, corridor: 7, rushAfterWindow: 5,
                     office: { window: 6, need: 4, silence: true, needReveal: true } },
    WAREHOUSE_SHADOW: { from: 180, weight: 3, warn: 5, step: [6, 8], darkMin: 2, darkMax: 4.5, darkBad: 6, corridor: 4,
                     office: { window: 5, need: 3, silence: false } },
    FAKE_EMPLOYEE: { from: 240, weight: 3, warn: 4, office: { window: 10, need: 5, silence: true }, mimicEvery: [3, 5] },
    CAMERA_WOMAN:  { from: 240, weight: 2, warn: 3, stare: 12, gazePerSec: 15, leaveSilence: 5, final: { window: 7, need: 4 } },
  },
  respawnCooldown: [20, 45],

  director: {
    maxActive: [1, 1, 2, 2, 3, 3],
    gap: [[22, 32], [14, 24], [12, 20], [9, 16], [7, 12], [6, 10]],
    firstAt: [45, 85],
    officeQueueGap: 17,        // 監視室の侵入試行どうしの間（監視室ロックのクールダウン15秒＋α）
    lightsCdMaxForShadow: 8,
    officeCdMaxForEmployee: 6,
  },

  customers: {
    gap: [[10, 18], [12, 22], [16, 28], [20, 34], [22, 40], [16, 28]],
    maxInStore: 4, walkLot: [6, 9], enter: 2, shop: [25, 55], halfShop: [60, 95], exitLot: 3,
    leaveAfterWait: 12,
    kinds: [
      ['salary', 5], ['student', 4], ['granny', 2], ['night', 3], ['half', 2], ['banana', 2], ['hurry', 2], ['manager', 0.6],
    ],
  },

  complaints: { max: 5, warnAt: 4, perCustomerCd: 30, globalGap: 2, doorWait: 5, bcWindow: 30, bcCount: 3, darkLong: 3, disturbMin: 1, disturbCount: 2 },

  mic: {
    ambientSec: 3, voiceSec: 3,
    onAboveFloorDb: 9, onBelowVoiceDb: 12, hystDb: 3, screamAboveVoiceDb: 8,
    minVoice: 0.15, minScream: 0.2, endHold: 0.35, smooth: 0.35,
    selfGateDb: 8,       // ゲーム自身の音が大きい間は悲鳴の判定を上げる
    sensitivity: 0,      // 設定のマイク感度（dB。正で敏感）
  },

  anomalies: [
    { id: 'A01', p: 0.30, cam: 3, dur: 7 },  { id: 'A02', p: 0.25, cam: 3, dur: 5 },
    { id: 'A03', p: 0.25, cam: 2, dur: 5 },  { id: 'A04', p: 0.20, cam: 4, dur: 6 },
    { id: 'A05', p: 0.20, cam: 3, dur: 4, audible: true }, { id: 'A06', p: 0.15, cam: 3, dur: 6 },
    { id: 'A07', p: 0.15, cam: 0, dur: 6 },  { id: 'A08', p: 0.12, cam: 2, dur: 14 },
    { id: 'A09', p: 0.10, cam: 3, dur: 5 },  { id: 'A10', p: 0.08, cam: 0, dur: 6, audible: true },
    { id: 'A11', p: 0.05, cam: 5, dur: 10 }, { id: 'A12', p: 0.03, cam: 6, dur: 8 },
    { id: 'A13', p: 0.02, cam: 0, dur: 4, audible: true, needVoice: true }, { id: 'A14', p: 0.01, cam: 5, dur: 6 },
  ],
  anomalyWindow: [25, 345], anomalyGap: 18,
}

export const CAM_IDS = [1, 2, 3, 4, 5]
export const GHOST_IDS = ['WHITE_WOMAN', 'FACELESS_MAN', 'FAKE_CUSTOMER', 'WAREHOUSE_SHADOW', 'FAKE_EMPLOYEE', 'CAMERA_WOMAN']
export const DEATH_IDS = [...GHOST_IDS, 'FIRED']
