// og.png（1200x630）: 駐車場のカメラの絵＋題名。node og.mjs
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const ROOT = import.meta.dirname
const bg = readFileSync(ROOT + '/img/title.webp').toString('base64')
const b = await chromium.launch(), q = await (await b.newContext({ viewport: { width: 1200, height: 630 } })).newPage()
await q.setContent(`<!doctype html><meta charset=utf-8><style>
*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;overflow:hidden;position:relative;background:#050606 url(data:image/webp;base64,${bg}) center 60%/cover;font-family:"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif}
.dim{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,.1) 38%,rgba(0,0,0,.2) 62%,rgba(0,0,0,.85) 100%)}
.t{position:absolute;left:64px;bottom:98px;color:#eef3ea;font-weight:900;font-size:132px;line-height:1;letter-spacing:.04em;text-shadow:0 4px 0 #000,0 0 30px rgba(0,0,0,.8)}
.s{position:absolute;left:68px;bottom:44px;color:#f0a83a;font-weight:800;font-size:36px;letter-spacing:.12em;text-shadow:0 2px 6px #000}
.o{position:absolute;left:44px;top:34px;color:#dfeadc;font:600 30px ui-monospace,Menlo,monospace;text-shadow:0 2px 4px #000}.o i{display:inline-block;width:16px;height:16px;border-radius:50%;background:#d33;margin-right:10px}
.c{position:absolute;left:44px;top:74px;color:#dfeadc;font:600 24px ui-monospace,Menlo,monospace;text-shadow:0 2px 4px #000;opacity:.9}
</style><div class=dim></div><div class=o><i></i>CAM01 REC</div><div class=c>AM 02:41</div><div class=t>深夜スーパー</div><div class=s>叫んだら、見つかる。</div>`)
await q.waitForTimeout(500); await q.screenshot({ path: ROOT + '/og.png' }); await b.close(); console.log('og.png')
