// 白い服の女: 施錠のタイミングごとに、帰るか入るかを確かめる（2026-12-24）
import { createGame, step, input, spawn } from './core.js'
function run(name, plan) {
  const G = createGame({ seed: 7, mic: false }); G.nextGhostAt = 1e9; G.nextCustAt = 1e9; G.anomalies = []
  input(G, { type: 'cam', cam: 2 })
  const g = spawn(G, 'WHITE_WOMAN') || G.ghosts[0]
  let out = null, seen = new Set()
  for (let i = 0; i < 1200 && !out; i++) {
    plan(G, g, seen)
    step(G, 0.05)
    for (const e of G.events.splice(0)) { seen.add(e.type); if (e.type === 'repel') out = '帰った'; if (e.type === 'ghostEnter') out = '入った' }
    if (G.ended) out = '終了:' + G.ended
  }
  console.log(name.padEnd(34), out, g.early ? '(早すぎ扱い)' : '')
}
const lock = G => { if (!G.eq.door.on) input(G, { type: 'door' }) }
const unlock = G => { if (G.eq.door.on) input(G, { type: 'door' }) }
run('鍵なし', () => {})
run('ドアを開けようとした時に施錠', (G, g, s) => { if (s.has('doorTry')) lock(G) })
run('顔を上げた時に施錠', (G, g, s) => { if (s.has('faceUp')) lock(G) })
run('駐車場にいる間に施錠→放置', (G, g) => { if (g.loc === 1 && g.st === 'APPROACHING') lock(G) })
let re = 0
run('早く閉め→自然に開く→開けようとした時に再施錠', (G, g, s) => { if (g.loc === 1 && g.st === 'APPROACHING' && !g.early) lock(G); if (g.early && g.st === 'ATTEMPTING_ENTRY') lock(G) })
run('施錠して2秒で外す', (G, g, s) => { if (s.has('doorTry')) { if (!re) { lock(G); re = G.t } else if (G.t - re > 2) unlock(G) } })
