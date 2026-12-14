// Checks src/data/drinks.json so a 600+ entry dataset stays consistent.
// Run: npm run validate:data
import { readFileSync } from 'node:fs'

const drinks = JSON.parse(readFileSync(new URL('../src/data/drinks.json', import.meta.url), 'utf8'))
const familiesSrc = readFileSync(new URL('../src/data/families.js', import.meta.url), 'utf8')
const familyIds = [...familiesSrc.matchAll(/id: '([a-z]+)'/g)].map((m) => m[1])
const glassSrc = readFileSync(new URL('../src/components/Glassware.jsx', import.meta.url), 'utf8')
const glassIds = new Set([...glassSrc.matchAll(/^\s{2}([a-z]+): \{/gm)].map((m) => m[1]))

const errors = []
let drafts = 0
const seen = new Set()
const perFamily = Object.fromEntries(familyIds.map((f) => [f, 0]))
const AXES = ['sweetness', 'bitterness', 'body', 'oak', 'acidity']
const PRECISION = ['exact', 'area', 'disputed']
const CONTINENTS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania']
const undisputed = Object.fromEntries(familyIds.map((f) => [f, 0]))

drinks.forEach((d, i) => {
  const at = `#${i} ${d.id ?? '(no id)'}`
  const err = (m) => errors.push(`${at}: ${m}`)
  if (!d.id || seen.has(d.id)) err('missing or duplicate id')
  seen.add(d.id)
  if (!familyIds.includes(d.family)) err(`unknown family "${d.family}"`)
  else perFamily[d.family]++
  if (d.draft) { drafts++; if (!d.name || !d.family) err('draft needs name and family'); return }
  if (d.image && !d.imageCredit?.attribution) err('image without imageCredit.attribution')
  if (!d.name || !d.country || !d.region || !d.story || !d.style) err('missing name/style/country/region/story')
  if (typeof d.abv !== 'number' || d.abv < 0 || d.abv > 100) err('abv must be a number 0-100')
  if (!glassIds.has(d.glass)) err(`unknown glass "${d.glass}"`)
  if (!/^#[0-9a-f]{6}$/i.test(d.color ?? '')) err('color must be #rrggbb')
  AXES.forEach((a) => {
    const v = d.sensory?.[a]
    if (!Number.isInteger(v) || v < 0 || v > 10) err(`sensory.${a} must be an integer 0-10`)
  })
  if (!Array.isArray(d.clues) || d.clues.length !== 3) err('needs exactly 3 clues')
  const o = d.origin
  if (!o || !(o.lat >= -90 && o.lat <= 90) || !(o.lng >= -180 && o.lng <= 180)) err('origin lat/lng out of range')
  if (!PRECISION.includes(o?.precision)) err(`origin.precision must be one of ${PRECISION.join(', ')}`)
  else if (o.precision !== 'disputed' && d.family in undisputed) undisputed[d.family]++
  if (!CONTINENTS.includes(d.continent)) err(`continent must be one of ${CONTINENTS.join(', ')}`)
  if (!('image' in d)) err('missing "image" key (use null when there is no photo)')
  // Clues must not give away the full name.
  const full = (d.name || '').replace(/\(.*?\)/g, '').trim().toLowerCase()
  if (full.length > 3 && d.clues?.some((c) => c.toLowerCase().includes(full))) err('a clue contains the drink name')
})

for (const [f, n] of Object.entries(undisputed)) {
  if (n < 2 && perFamily[f] > 0) errors.push(`family "${f}" has ${n} undisputed drink(s); Daily flights need at least 2`)
}
console.log(`${drinks.length} drinks (${drafts} drafts, skipped by the game)`)
for (const [f, n] of Object.entries(perFamily)) console.log(`  ${f.padEnd(12)} ${n}`)
if (errors.length) {
  console.error(`\n${errors.length} problem(s):\n- ` + errors.join('\n- '))
  process.exit(1)
}
console.log('OK')
