// マイク（仕様10）。音声認識はしない。音量の特徴だけで 沈黙 / 声 / 悲鳴 を分ける。
// 音は端末の外に出さない。放送の声は真似の演出のために、最後の1回分だけメモリに置く（保存しない）。
import { CFG } from './config.js'

const dbOf = rms => 20 * Math.log10(rms + 1e-9)
const pct = (arr, p) => { if (!arr.length) return -100; const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))] }

export const Mic = {
  on: false, stream: null, ctx: null, an: null, buf: null, proc: null,
  floorDb: -60, voiceDb: -30, thr: { on: -45, off: -48, scream: -20 }, sens: 0,
  db: -100, sdb: -100, state: 'silent', above: 0, below: 0, scrAbove: 0, peak: 0,
  rec: null, recording: false, lastClip: null, calib: null, log: null,
  async request() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomedia')
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } })
    const AC = window.__micAC || window.AudioContext || window.webkitAudioContext
    this.ctx = new AC()
    try { await this.ctx.resume() } catch (e) {}
    const src = this.ctx.createMediaStreamSource(this.stream)
    this.an = this.ctx.createAnalyser(); this.an.fftSize = 1024; this.an.smoothingTimeConstant = 0
    src.connect(this.an)
    this.buf = new Float32Array(this.an.fftSize)
    // 放送の声を拾う（真似の演出用）。音量0の箱を通して鳴らさない
    try {
      this.proc = this.ctx.createScriptProcessor(2048, 1, 1)
      const z = this.ctx.createGain(); z.gain.value = 0
      src.connect(this.proc); this.proc.connect(z); z.connect(this.ctx.destination)
      this.proc.onaudioprocess = e => { if (this.recording && this.rec && this.rec.len < this.rec.max) { const d = e.inputBuffer.getChannelData(0); this.rec.chunks.push(new Float32Array(d)); this.rec.len += d.length } }
    } catch (e) { this.proc = null }
    this.on = true; this.t0 = performance.now()
    return true
  },
  measure() {
    if (!this.on || !this.an) return -100
    this.an.getFloatTimeDomainData(this.buf)
    let s = 0, pk = 0; for (const v of this.buf) { s += v * v; const a = Math.abs(v); if (a > pk) pk = a }
    this.db = dbOf(Math.sqrt(s / this.buf.length)); this.peak = pk
    return this.db
  },
  // キャリブレーション: 'quiet' で環境音、'speak' で普通の声
  calibStart(phase) { this.calib = { phase, s: [] } },
  calibSample() { if (this.calib) { const d = this.measure(); this.calib.s.push(d); if (this.log) this.log.push([+((performance.now() - this.t0) / 1000).toFixed(2), +d.toFixed(1), 'cal']) } },
  calibEnd() {
    const c = this.calib; this.calib = null; if (!c) return
    if (c.phase === 'quiet') this.floorDb = Math.max(-90, pct(c.s, 0.5))
    else {
      const loud = c.s.filter(d => d > this.floorDb + 6)
      this.voiceDb = loud.length >= 8 ? pct(loud, 0.8) : this.floorDb + 22
      if (this.voiceDb < this.floorDb + 10) this.voiceDb = this.floorDb + 10
    }
    this.setThresholds()
  },
  setThresholds() {
    const M = CFG.mic, s = this.sens
    const on = Math.max(this.floorDb + M.onAboveFloorDb, this.voiceDb - M.onBelowVoiceDb) - s
    this.thr = { on, off: on - M.hystDb, scream: Math.max(this.voiceDb + M.screamAboveVoiceDb, on + 12) - s }
  },
  // 毎フレーム: 平滑化＋ヒステリシス＋最低継続時間。gameLevel はゲーム自身の出している音の大きさ（0〜1）
  classify(dt, gameLevel = 0) {
    if (!this.on) return 'silent'
    const M = CFG.mic, d = this.measure()
    this.sdb = this.sdb < -99 ? d : this.sdb + (d - this.sdb) * Math.min(1, dt / M.smooth * 2.5)
    const gate = gameLevel > 0.15 ? M.selfGateDb : 0
    const isOn = this.state === 'silent' ? d > this.thr.on + gate * 0.5 : d > this.thr.off
    if (isOn) { this.above += dt; this.below = 0 } else { this.below += dt; this.above = Math.max(0, this.above - dt * 2) }
    if (d > this.thr.scream + gate) this.scrAbove += dt; else this.scrAbove = Math.max(0, this.scrAbove - dt * 0.5)
    let st = this.state
    if (st === 'silent' && this.above >= M.minVoice) st = 'voice'
    if (st !== 'silent' && this.scrAbove >= M.minScream) st = 'scream'
    if (st !== 'silent' && this.below >= M.endHold) { st = 'silent'; this.scrAbove = 0 }
    if (st === 'scream' && this.scrAbove <= 0 && this.below < M.endHold) st = 'voice'
    this.state = st
    if (this.log) this.log.push([+((performance.now() - this.t0) / 1000).toFixed(2), +d.toFixed(1), st])
    return st
  },
  level() { return this.on ? Math.max(0, Math.min(1, (this.sdb - this.floorDb) / Math.max(10, this.voiceDb + 10 - this.floorDb))) : 0 },
  recStart() { if (!this.on || !this.proc) return; this.rec = { chunks: [], len: 0, max: (this.ctx.sampleRate || 48000) * 5 }; this.recording = true },
  recEnd(valid) {
    this.recording = false
    if (!this.rec) return
    if (valid && this.rec.len > 4000) { const out = new Float32Array(this.rec.len); let o = 0; for (const c of this.rec.chunks) { out.set(c, o); o += c.length } this.lastClip = { data: out, rate: this.ctx.sampleRate } }
    this.rec = null
  },
  // ゲーム終了・離脱でマイクを止めて、録音を捨てる（仕様10.7）
  stop() {
    this.recording = false; this.rec = null; this.lastClip = null
    if (this.stream) for (const t of this.stream.getTracks()) { try { t.stop() } catch (e) {} }
    if (this.proc) { try { this.proc.disconnect(); this.proc.onaudioprocess = null } catch (e) {} }
    if (this.ctx) { try { this.ctx.close() } catch (e) {} }
    this.stream = null; this.ctx = null; this.an = null; this.proc = null; this.on = false; this.state = 'silent'; this.above = this.below = this.scrAbove = 0; this.sdb = -100
  },
  live() { return !!(this.stream && this.stream.getTracks().some(t => t.readyState === 'live')) },
}
