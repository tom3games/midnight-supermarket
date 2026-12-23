import '../mute-auto.mjs'   // ブラウザでは音を出さない。音は記録して後から重ねる
// X 用の縦動画（1080x1920・30fps）。node promo/film.mjs   （環境変数 SEED=7 TAG=v1 DRY=1 など）
// 普通の夜勤 → 白い服の女を監視カメラで見つけて入口を施錠 → 帰る → 油断（売場を見ている）→ もう一度来て全画面の顔でやられる → 題名
// 字幕は結果の予告1つ。ゲームの本体ファイルは変えない（撮影用の差し込みはこの台本の中だけ）
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve, open, Recorder, mix, encode, inspect, stills } from '../../_shared/promo-film.mjs'
import { TAP_HAND_INIT } from '../../_shared/tap-hand.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const ROOT = new URL('..', import.meta.url).pathname
const SEED = +(process.env.SEED || 7)
const TAG = process.env.TAG || 'v1'
const CAPTION = process.env.CAPTION || '深夜のスーパーで<br>一人で夜勤した結果'
const TMP = process.env.FRAMES || join(tmpdir(), 'ms-frames-' + TAG); mkdirSync(TMP, { recursive: true })
const OUT_DIR = join(ROOT, 'promo/out'); mkdirSync(OUT_DIR, { recursive: true })
const OUT = join(OUT_DIR, `midnight-supermarket-x-${TAG}.mp4`)
const srv = await serve(ROOT, {})
const { b, p, errs } = await open({ chromium, port: srv.port, path: `/?lang=ja&seed=${SEED}`, ready: '__msReady' })
await p.context().addInitScript(TAP_HAND_INIT)
await p.reload(); await p.waitForFunction(() => window.__msReady, null, { timeout: 60000 }); await p.waitForTimeout(1500)
await p.evaluate(cap => {
  const F = window.__film
  const st = document.createElement('style')
  st.textContent = `#tmSupport,[id*=upport],ins,iframe{display:none!important}
  #__cap{position:fixed;left:0;right:0;top:50px;z-index:60;text-align:center;font:900 27px/1.35 var(--min);color:#f2efe2;letter-spacing:.06em;-webkit-text-stroke:6px #0b0c0c;paint-order:stroke fill;pointer-events:none;white-space:nowrap}
  #__end{position:fixed;inset:0;z-index:70;background:#0b0c0c;display:flex;flex-direction:column;align-items:center;justify-content:center;opacity:0;pointer-events:none}
  #__end .sg{background:#1b5e3a;color:#f2efe2;padding:12px 20px 14px;border-bottom:4px solid #0f3a23;box-shadow:0 0 30px rgba(120,220,160,.25);transform:rotate(-1.5deg)}
  #__end small{display:block;font:700 12px var(--mono);letter-spacing:.32em;opacity:.85}
  #__end b{display:block;font:800 46px/1.1 var(--min);letter-spacing:.06em;white-space:nowrap}
  #__end p{margin-top:26px;font:700 15px var(--mono);letter-spacing:.12em;color:#d9e6d6;text-align:center}
  #__end p i{display:block;font-style:normal;margin-top:8px;font-size:12px;opacity:.7;letter-spacing:.06em}`
  document.head.appendChild(st)
  F.hookSnd(); F.on()
  const capEl = document.createElement('div'); capEl.id = '__cap'; capEl.innerHTML = cap; document.body.appendChild(capEl)
  const end = document.createElement('div'); end.id = '__end'; end.innerHTML = '<div class="sg"><small>MIDNIGHT SUPERMARKET</small><b>深夜スーパー</b></div><p>tom3games.com<i>ブラウザで無料</i></p>'; document.body.appendChild(end)
  const $ = id => document.getElementById(id)
  const center = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
  const tapEl = el => { if (!el) return; const c = center(el); __hand.tap(c.x, c.y); el.click() }
  const S = { ph: 'title', k: 0, ff: [], speed: 1, log: [] }
  F.S = S
  const note = s => { S.log.push([+F.t().toFixed(2), s]) }
  const setSpeed = n => { if (S.speed !== n) { S.speed = n; ms.dbg.speed(n) } }
  const W = () => ms.G && ms.G.ghosts.find(g => g.type === 'WHITE_WOMAN')
  F.tick = () => {
    const f = F.f, G = ms.G
    if (S.capOff == null && S.ph === 'play' && S.k > 50) { S.capOff = f; $('__cap').style.transition = 'opacity .35s'; $('__cap').style.opacity = '0' }
    if (S.ph === 'title') { if (f === 50) tapEl($('bStart')); if (f === 51) { S.ph = 'notice'; S.k = 0; note('start'); const c = $('__cap'); c.style.transition = 'opacity .2s'; c.style.opacity = '0' } return false }
    if (S.ph === 'notice') {
      S.k++
      if (S.k === 16 || S.k === 32 || S.k === 48) tapEl($('bNoticeNext'))
      if (S.k === 66) tapEl($('bMicNo'))
      if (ms.UI.view === 'vPlay') { S.ph = 'play'; S.k = 0; S.p = 'calm1'; note('play'); const c = $('__cap'); c.style.transition = 'opacity .25s'; c.style.opacity = '1' }
      return false
    }
    S.k++
    const w = W(), UI = ms.UI
    const cam = n => { if (!(G.view.mode === 'cam' && G.view.cam === n)) tapEl($('c' + n)) }
    if (G.ended) {
      if (S.endAt == null) { S.endAt = f; setSpeed(1); note('dead ' + G.ended.cause) }
      const e = f - S.endAt
      if (e === 52) { const el = $('__end'); el.style.transition = 'opacity .45s'; el.style.opacity = '1' }
      F.gain('bgm', 0); F.gain('amb', 0); F.gain('store', 0)
      return e > 52 + 85
    }
    switch (S.p) {
      case 'calm1': setSpeed(1); if (S.k === 1) cam(1); if (S.k === 34) cam(3); if (S.k === 66) cam(1); if (S.k >= 78) S.p = 'ff1'; break
      case 'ff1': setSpeed(16); if (w) { S.p = 'see'; S.k = 0; cam(1); note('woman seen t=' + G.t.toFixed(1)) } break
      case 'see': setSpeed(S.k < 45 ? 1 : 3); if (w && w.loc === 2) { S.p = 'warn'; S.k = 0; setSpeed(1); cam(2) } break
      case 'warn': setSpeed(1); if (w && w.st === 'ATTEMPTING_ENTRY' && S.k > 8) { tapEl($('kDoor')); S.p = 'locked'; S.k = 0; note('lock t=' + G.t.toFixed(1)) } break
      case 'locked': setSpeed(1); if (S.k === 60) cam(3); if (S.k >= 100) { S.p = 'ff2'; S.k = 0; S.gone = 0 } break
      case 'ff2': { setSpeed(14); if (S.k === 30) cam(3); const w2 = W(); if (S.k > 60 && w2 && w2.st === 'APPROACHING') { S.p = 'run'; S.k = 0; note('woman again t=' + G.t.toFixed(1)) } break }
      case 'run': { const w2 = W(); const at = w2 && w2.loc === 5
        if (at && !S.cam5) { S.cam5 = 1; cam(5); note('cam5 t=' + G.t.toFixed(1)) }
        setSpeed(at ? (w2.st === 'ATTEMPTING_ENTRY' ? 1 : 2) : w2 && w2.loc >= 2 ? 4 : 8)
        if (w2 && w2.loc === 3 && !S.seen3) { S.seen3 = 1; note('woman in aisle t=' + G.t.toFixed(1)) } break }
    }
    const door = G.ghosts.some(g => g.loc === 5 && (g.st === 'ATTEMPTING_ENTRY' || g.st === 'BLOCKED'))
    const v = G.view
    F.gain('bgm', door ? 0 : 0.24); F.gain('amb', 0.22); F.gain('store', v.mode === 'cam' && (v.cam === 3 || v.cam === 2) ? 0.14 : 0.03)
    if (S.speed > 2) S.ff.push(f)
    return false
  }
}, CAPTION)
const rec = new Recorder(p, TMP)
const t0 = Date.now()
await rec.run(F => F.tick(), { max: 30 * 70 })
const { recs, gains, S, cause, gt } = await p.evaluate(() => ({ recs: __film.rec, gains: __film.gains, S: __film.S, cause: ms.G.ended && ms.G.ended.cause, gt: ms.G.t }))
console.log(JSON.stringify({ sec: rec.sec, errs, cause, gameT: gt, log: S.log, took: ((Date.now() - t0) / 1000) | 0 }))
await b.close(); srv.close()
writeFileSync(join(TMP, 'recs.json'), JSON.stringify({ recs, S }))
if (process.env.DRY) process.exit(0)
const ffSet = new Set(S.ff)
const wav = join(TMP, 'a.wav')
mix({ rec: recs, gains, dur: rec.sec, root: ROOT, out: wav, skip: e => e.k === 'p' && ffSet.has(Math.round(e.t * 30)) })
// 山場（やられる瞬間の叫び）だけを大きく: それまでの音を DROP dB 下げてから整える（全体を揃えると叫びが埋もれる）
const dead = S.log.find(l => /^dead/.test(l[1]))[0], DROP = +(process.env.DROP || 8)
const wav2 = join(TMP, 'a2.wav')
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-af', `volume=-${DROP}dB:enable='lt(t,${(dead + 0.1).toFixed(2)})'`, wav2])
encode({ frames: TMP, wav: wav2, out: OUT, crf: 19 })
stills(OUT, Array.from({ length: Math.floor(rec.sec / 2) }, (_, i) => i * 2 + 0.3), join(TMP, 's'))
console.log(JSON.stringify(inspect(OUT)))
console.log('stills', TMP)
