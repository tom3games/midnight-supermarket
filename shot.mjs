import './mute-auto.mjs'
// 各カメラの絵を場面ごとに撮る（目で見る用）。node shot.mjs → shots/scene-*.png と shots/scenes.png（縮小の一覧）
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
const ROOT = import.meta.dirname, PORT = 5783
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 500))
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 390, height: 844 } })
p.on('pageerror', e => console.log('ERR', e.message))
await p.goto(`http://localhost:${PORT}/?seed=12`); await p.waitForFunction(() => window.__msReady)
await p.evaluate(() => ms.dbg.start(false)); await p.waitForTimeout(200)
const scenes = [
  ['1-parking-woman', `ms.dbg.step(60); ms.dbg.spawn('WHITE_WOMAN'); ms.dbg.step(3); ms.input({type:'cam',cam:1})`],
  ['2-entrance-woman', `const g=ms.G.ghosts.find(g=>g.type==='WHITE_WOMAN'); g.loc=2; g.phase('ATTEMPTING_ENTRY',3); ms.input({type:'cam',cam:2})`],
  ['3-floor-faceless', `ms.G.ghosts.length=0; const f=ms.dbg.spawn('FACELESS_MAN'); f.stage=1; ms.dbg.step(20); ms.input({type:'cam',cam:3})`],
  ['3-floor-fake', `ms.G.ghosts.length=0; const f=ms.dbg.spawn('FAKE_CUSTOMER'); f.loc=3; f.revealed=true; f.reaction='camera'; f.phase('WARNING',8); ms.input({type:'cam',cam:3})`],
  ['4-stock-shadow', `ms.G.ghosts.length=0; const s=ms.dbg.spawn('WAREHOUSE_SHADOW'); s.phase('APPROACHING',7); s.stage=1; s.visibleAt=ms.G.t; ms.input({type:'cam',cam:4})`],
  ['5-hall-employee', `ms.G.ghosts.length=0; const e=ms.dbg.spawn('FAKE_EMPLOYEE'); e.phase('ATTEMPTING_ENTRY',10); ms.input({type:'cam',cam:5})`],
  ['6-office-knock', `ms.input({type:'office'})`],
  ['7-camera-woman', `ms.G.ghosts.length=0; ms.input({type:'cam',cam:3}); const c=ms.dbg.spawn('CAMERA_WOMAN'); c.phase('STARING',12); c.t0=ms.G.t-3`],
]
const files = []
for (const [name, js] of scenes) {
  await p.evaluate(js); await p.evaluate(() => ms.dbg.pause(true)); await p.waitForTimeout(350)
  const f = `shots/scene-${name}.png`; await (await p.$('#cv')).screenshot({ path: f }); files.push(f)
  await p.evaluate(() => ms.dbg.pause(false))
}
await p.screenshot({ path: 'shots/scene-full.png' })
await b.close(); server.kill()
const args = files.flatMap(f => ['-i', f])
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-filter_complex', `xstack=inputs=${files.length}:layout=0_0|w0_0|w0+w1_0|w0+w1+w2_0|0_h0|w0_h0|w0+w1_h0|w0+w1+w2_h0,scale=800:-1`, 'shots/scenes.png'], { cwd: ROOT })
console.log('shots/scenes.png')
