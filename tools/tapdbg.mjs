import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const srv = spawn(process.execPath, ['server.mjs'], { cwd: process.argv[2], env: { ...process.env, PORT: '5391' } })
await new Promise(r => setTimeout(r, 800))
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const p = await ctx.newPage()
await p.goto('http://localhost:5391/?seed=3'); await p.waitForFunction(() => window.__msReady)
await p.evaluate(() => { ms.dbg.start(false) }); await p.waitForTimeout(500)
await p.evaluate(() => { ms.dbg.pause(true); window.__c = []; for (const id of ['kDoor', 'kBc']) document.getElementById(id).addEventListener('click', e => __c.push(id + ':' + e.isTrusted + ':' + Math.round(performance.now()))) ; const oi = ms.input })
const r = await (await p.$('#kDoor')).boundingBox(); await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(500)
console.log(await p.evaluate(() => [__c, ms.G.eq.door, ms.G.view]))
await b.close(); srv.kill()
