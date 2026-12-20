// 怪異の重なりで、必要な装置のクールダウンが期限に間に合わない場面を数える（中身は変えない・観察だけ）
import { createGame, step } from '../core.js'
import { makeBot } from '../bots.js'
const N = +process.argv[2] || 300, kinds = (process.argv[3] || 'correct,novice').split(',')
let dbgN = 0
for (const mic of [true, false]) for (const kind of kinds) {
  const cnt = {}, deathCtx = {}; let nights = 0, nightsHit = 0, deathsAfterHit = 0, deaths = 0
  for (let s = 1; s <= N; s++) {
    const G = createGame({ seed: s, mic }), B = makeBot(kind, s); nights++
    const seen = new Set(); let hit = 0
    const mark = (k, g) => { const key = k + g.uid; if (seen.has(key)) return; seen.add(key); cnt[k] = (cnt[k] || 0) + 1; hit++; if (process.env.DBG && dbgN++ < 6) console.log(s, k, G.t.toFixed(1), g.st, g.timer.toFixed(1), JSON.stringify(G.eq), G.ghosts.map(x=>x.type+":"+x.st+"@"+x.loc).join(",")) }
    for (let i = 0; i < 9000 && !G.ended; i++) {
      B.run(G, 0.05); step(G, 0.05); G.events.length = 0
      const E = G.eq, t = G.t, Cg = G.cfg.ghosts
      const lightsReadyAt = E.lights.on ? t + G.cfg.equip.lights.cooldown : E.lights.cdUntil
      const officeReadyAt = E.office.on ? t : E.office.cdUntil
      for (const g of G.ghosts) {
        if (g.type === 'FAKE_CUSTOMER' && g.revealed && g.loc === 3 && g.st === 'WARNING' && t - g.t0 < 0.1) {
          const lightsOtherArea = E.lights.on && E.lights.area === 4
          if ((lightsOtherArea ? t + G.cfg.equip.lights.cooldown : E.lights.cdUntil) > t + g.timer - Cg.FAKE_CUSTOMER.lightsNeed) mark('偽客の暴露→消灯が冷却中', g)
        }
        if (g.type === 'WAREHOUSE_SHADOW' && g.st === 'APPROACHING' && g.stage === 0 && t - g.t0 < 0.1) {
          const lightsOther = E.lights.on && E.lights.area === 3
          // 3段階のうち最後の段の終わりまでに消して戻せるか（ざっくり step 最短×3）
          if ((lightsOther ? t + G.cfg.equip.lights.cooldown : E.lights.cdUntil) > t + Cg.WAREHOUSE_SHADOW.step[0] * 2) mark('倉庫の影→消灯が冷却中', g)
        }
        if (g.st === 'ATTEMPTING_ENTRY' && g.loc === 5 && t - g.attemptStart < 0.1) {
          const O = Cg[g.type].office
          if (officeReadyAt > t + g.timer - O.need) mark('監視室→ロックが冷却中', g)
          if (g.type === 'FAKE_CUSTOMER' && !g.revealed && E.bc.cdUntil > t + g.timer - O.need) mark('監視室の偽客→放送が冷却中', g)
        }
        if (g.type === 'WHITE_WOMAN' && g.st === 'ATTEMPTING_ENTRY' && t - g.t0 < 0.1 && !E.door.on && E.door.cdUntil > t + g.timer) mark('白い女→入口ロックが冷却中', g)
      }
    }
    if (hit) nightsHit++
    if (G.ended.kind === 'dead') { deaths++; if (hit) deathsAfterHit++; deathCtx[G.ended.cause] = (deathCtx[G.ended.cause] || 0) + 1 }
  }
  console.log(`\n[${mic ? 'マイクあり' : 'マイクなし'}] ${kind}: 間に合わない場面のあった晩 ${nightsHit}/${nights}・死 ${deaths}（うちその晩 ${deathsAfterHit}）`)
  for (const [k, v] of Object.entries(cnt)) console.log('  ', k, v)
}
