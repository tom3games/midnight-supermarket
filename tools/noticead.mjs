// 公開版で、スタート後の貼り紙の下のスタート広告の判定（__tmStartAdWhy）を測る（2026-12-20）。中身は自動では入らない（ad-check 0.5）
import { webkit } from 'playwright'
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const b = await webkit.launch()
for (const [w, h] of [[390, 844], [402, 714], [375, 667], [375, 553], [360, 640]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, userAgent: UA }); const p = await ctx.newPage()
  await p.goto('https://tom3games.com/play/midnight-supermarket/?t=' + Date.now()); await p.waitForFunction(() => window.__msReady, null, { timeout: 30000 })
  await p.click('#bStart'); await p.waitForSelector('#vNotice:not([hidden])')
  await p.waitForFunction(() => window.__tmStartAdWhy, null, { timeout: 15000 }).catch(() => {})
  const r1 = await p.evaluate(() => { const s = document.getElementById('tmStartAd'), r = s && s.getBoundingClientRect(), n = document.getElementById('bNoticeNext').getBoundingClientRect(); return { why: window.__tmStartAdWhy, inNotice: !!(s && s.closest('#vNotice')), vis: s && s.style.visibility, adTop: r && Math.round(r.top), adBot: r && Math.round(r.bottom), gap: r && Math.round(r.top - n.bottom) } })
  await p.screenshot({ path: `${import.meta.dirname}/../shots/live-notice-${w}x${h}.png` })
  await p.click('#bNoticeNext'); await p.waitForTimeout(500)
  const r2 = await p.evaluate(() => ({ why: window.__tmStartAdWhy, vis: document.getElementById('tmStartAd')?.style.visibility, pg: document.getElementById('nPg').textContent }))
  console.log(w + 'x' + h, JSON.stringify(r1), JSON.stringify(r2))
  await ctx.close()
}
await b.close()
