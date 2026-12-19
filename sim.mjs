// 何百晩も回して、単純攻略で勝てないこと・正しい対処で勝てること・初めての人の勝率を数える。
// node sim.mjs [晩数=200] [bot名...]   結果は sim-last.txt にも書く
import { createGame, step } from './core.js'
import { makeBot } from './bots.js'
import { writeFileSync } from 'node:fs'

const N = +process.argv[2] || 200
const ALL = ['idle', 'doorSpam', 'officeSpam', 'bcSpam', 'lightSpam', 'oneCam', 'silent', 'holdAll', 'correct', 'novice']
const kinds = process.argv.slice(3).length ? process.argv.slice(3) : ALL
const MODES = process.env.MODES ? process.env.MODES.split(',') : ['mic', 'nomic']

export function night(kind, seed, mic = true) {
  const G = createGame({ seed, mic }), B = makeBot(kind, seed)
  const dt = 0.05
  for (let i = 0; i < 9000 && !G.ended; i++) { B.run(G, dt); step(G, dt); G.events.length = 0 }
  return G
}

const lines = []
const out = s => { console.log(s); lines.push(s) }
out(`晩数 ${N}  （seed 1..${N}）`)
for (const mode of MODES) {
  out(`\n== ${mode === 'mic' ? 'マイクあり' : 'マイクなし'} ==`)
  out('bot          クリア  解雇  平均生存  平均電力(クリア時)  死因の多い順')
  for (const k of kinds) {
    let win = 0, fired = 0, surv = 0, pw = 0, causes = {}, handled = {}, comp = 0, spawned = {}
    for (let s = 1; s <= N; s++) {
      const G = night(k, s, mode === 'mic')
      const e = G.ended
      surv += e.t
      if (e.kind === 'win') { win++; pw += G.power }
      else if (e.kind === 'fired') fired++
      else causes[e.cause] = (causes[e.cause] || 0) + 1
      comp += G.complaints; for (const h of G.stats.encountered) spawned[h] = (spawned[h] || 0) + 1
      for (const h of G.stats.handled) handled[h] = (handled[h] || 0) + 1
    }
    const top = Object.entries(causes).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${c}:${n}`).join(' ')
    out(`${k.padEnd(12)} ${(win / N * 100).toFixed(1).padStart(5)}%  ${(fired / N * 100).toFixed(0).padStart(3)}%  ${(surv / N / 60).toFixed(2)}時間   ${win ? (pw / win).toFixed(0) + '%' : '-'}        ${top}  クレーム平均${(comp / N).toFixed(1)}`)
    if (process.env.DIAG) out('   出現した晩: ' + Object.entries(spawned).map(([a, b]) => a.slice(0, 6) + ':' + b).join(' ') + '  対処成功: ' + Object.entries(handled).map(([a, b]) => a.slice(0, 6) + ':' + b).join(' '))
  }
}
writeFileSync(new URL('./sim-last.txt', import.meta.url), lines.join('\n') + '\n')
