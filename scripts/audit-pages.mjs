import fs from 'node:fs'
import path from 'node:path'

const dirs = ['src/pages', 'src/pages/user', 'src/pages/merchant', 'src/pages/admin']
const rows = []
for (const dir of dirs) {
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.tsx') || f.startsWith('_')) continue
    const p = path.join(dir, f)
    const s = fs.readFileSync(p, 'utf8')
    rows.push({
      file: p.replace(/\\/g, '/'),
      mascot: /<Mascot|MascotNote|mascot-slot|ASSETS\.clay/.test(s),
      empty: /EmptyState|EmptyArt/.test(s),
      error: /ErrorState/.test(s),
      skeleton: /Skeleton/.test(s),
      card: /className="[^"]*card|Card/.test(s),
      lines: s.split('\n').length,
    })
  }
}
const noMascot = rows.filter((r) => !r.mascot)
const noEmpty = rows.filter((r) => !r.empty)
console.log('pages:', rows.length)
console.log('无小据:', noMascot.map((r) => r.file).join(', ') || '无')
console.log('无空状态:', noEmpty.map((r) => r.file).join(', ') || '无')
console.log('最小行数页:', rows.sort((a, b) => a.lines - b.lines).slice(0, 8).map((r) => `${r.file}:${r.lines}`).join(', '))
