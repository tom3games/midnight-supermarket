// 勤務中のボタン列をカメラごとに撮る（2026-12-20）
import '../mute-auto.mjs'
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { webkit } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = import.meta.dirname + '/..', PORT = 5792
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 600))
const b = await webkit.launch(MUTE_LAUNCH)
for (const [w, h] of [[390, 844], [375, 553]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true }); await muteContext(ctx); const p = await ctx.newPage()
  await p.goto(`http://localhost:${PORT}/?seed=5`); await p.waitForFunction(() => window.__msReady)
  await p.evaluate(() => ms.dbg.start(false)); await p.waitForTimeout(400); await p.evaluate(() => ms.dbg.pause(true))
  for (const c of [1, 3, 5]) { await p.click('#c' + c); await p.waitForTimeout(150); await p.screenshot({ path: `${ROOT}/shots/panel-${w}x${h}-cam${c}.png` }) }
  await p.click('#kBc'); await p.waitForTimeout(150); await p.screenshot({ path: `${ROOT}/shots/panel-${w}x${h}-bc.png` })
  await ctx.close()
}
await b.close(); srv.kill()
