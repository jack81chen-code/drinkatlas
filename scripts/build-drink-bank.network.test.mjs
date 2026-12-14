// Run: npm run test:bank   (uses local mock servers only, no internet)
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { mkdtemp, mkdir, writeFile, readFile, access } from 'node:fs/promises'
import sharp from 'sharp'

const listen = (handler) =>
  new Promise((res) => {
    const s = http.createServer(handler)
    s.listen(0, '127.0.0.1', () => res({ s, url: `http://127.0.0.1:${s.address().port}` }))
  })

const png = await sharp({ create: { width: 1000, height: 700, channels: 3, background: '#b45309' } }).png().toBuffer()
const commonsCalls = []
const wikiCalls = []

const img = await listen((req, res) => { res.setHeader('content-type', 'image/png'); res.end(png) })
const info = (name, lic = 'CC BY-SA 4.0') => ({
  title: `File:${name}`,
  imageinfo: [{ url: `${img.url}/${name}`, thumburl: `${img.url}/${name}`, descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}`, width: 1000, height: 700, mime: 'image/png',
    extmetadata: { LicenseShortName: { value: lic }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' }, Artist: { value: '<a href="//x">Jane <span>Doe</span></a>' } } }],
})
const commons = await listen((req, res) => {
  const titles = new URL(req.url, 'http://x').searchParams.get('titles').split('|')
  commonsCalls.push(titles)
  const pages = titles.map((t) => (t.includes('Missing') ? { title: t, missing: true } : info(t.replace(/^File:/, ''))))
  res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ query: { pages } }))
})
const wiki = await listen((req, res) => {
  const t = new URL(req.url, 'http://x').searchParams.get('titles') || ''
  wikiCalls.push(t)
  const many = Array.from({ length: 40 }, (_, i) => ({ title: i % 2 ? `File:Photo ${i}.jpg` : `File:Drawing ${i}.svg` }))
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify({ query: { pages: [{ title: t, fullurl: `https://en.wikipedia.org/wiki/${t}`, extract: 'A drink from Ireland. It is tasty.', images: many }] } }))
})

process.env.COMMONS_API = commons.url
process.env.WIKI_API = wiki.url
process.env.WIKI_DELAY_MS = '0'
const root = await mkdtemp(path.join(os.tmpdir(), 'bank-'))
process.env.GT_ROOT = root
await mkdir(path.join(root, 'data'), { recursive: true })
await mkdir(path.join(root, 'src/data'), { recursive: true })
await writeFile(path.join(root, 'src/data/families.js'), "export const F = [{ id: 'beer' }]\n")
await writeFile(path.join(root, 'data/seed-drinks.csv'),
  ['id,name,family,commons_file', 'pinned,Pinned Ale,beer,File:Guinness_pint.jpg', 'bad-svg,Svg Ale,beer,File:Logo.svg', 'gone,Gone Ale,beer,File:Missing_one.jpg', 'auto,Auto Ale,beer,'].join('\n') + '\n')

const { main, normalizeCommonsFile, getWithRetry } = await import('./build-drink-bank.js')

test('normalizeCommonsFile accepts File: names, underscores and URLs', () => {
  assert.equal(normalizeCommonsFile('File:Guinness_pint.jpg'), 'Guinness pint.jpg')
  assert.equal(normalizeCommonsFile('guinness pint.jpg'), 'Guinness pint.jpg')
  assert.equal(normalizeCommonsFile('https://commons.wikimedia.org/wiki/File:A%C3%A9_b.jpg'), 'Aé b.jpg')
})

test('fetch is aborted after the timeout when a server stalls', async () => {
  const stall = await listen(() => {}) // never answers
  const t0 = Date.now()
  await assert.rejects(getWithRetry(stall.url, 2, { timeoutMs: 150, delayMs: 0 }), /timed out after 150 ms/)
  assert.ok(Date.now() - t0 < 3000, `took ${Date.now() - t0} ms`)
  stall.s.closeAllConnections?.(); stall.s.close()
})

test('commons_file skips Wikipedia discovery; otherwise at most 10 non-SVG candidates are checked', async () => {
  const { out, reviewRows } = await main([])
  const by = Object.fromEntries(out.map((d) => [d.id, d]))

  assert.equal(by.pinned.imageCredit.file, 'File:Guinness pint.jpg')
  assert.equal(by.pinned.imageCredit.author, 'Jane Doe') // HTML stripped
  assert.ok(await access(path.join(root, 'public/drinks/pinned.webp')).then(() => true, () => false))
  const meta = await sharp(path.join(root, 'public/drinks/pinned.webp')).metadata()
  assert.equal(meta.width, 600)
  assert.equal(meta.format, 'webp')
  assert.ok(commonsCalls.some((c) => c.length === 1 && c[0] === 'File:Guinness pint.jpg'))

  assert.ok(!by['bad-svg'].image)
  assert.match(reviewRows.find((r) => r.id === 'bad-svg').notes, /never used/)
  assert.ok(!by.gone.image)
  assert.match(reviewRows.find((r) => r.id === 'gone').notes, /not on Commons/)
  assert.ok(!commonsCalls.some((c) => c.some((t) => /Logo\.svg/.test(t))), 'svg must never reach Commons')

  const autoCall = commonsCalls.find((c) => c.length > 1)
  assert.equal(autoCall.length, 10)
  assert.ok(autoCall.every((t) => !/\.svg$/i.test(t)))
  assert.ok(by.auto.image)
  const json = JSON.parse(await readFile(path.join(root, 'src/data/drinks.json'), 'utf8'))
  assert.equal(json.length, 4)
})

test('incremental rerun: drinks with an imageCredit and a local .webp trigger no image fetches', async () => {
  const before = commonsCalls.length
  await main([])
  const fresh = commonsCalls.slice(before).flat()
  assert.ok(fresh.every((t) => /Missing one/.test(t)), `unexpected Commons lookups: ${fresh.join(', ')}`)
  const forced = commonsCalls.length
  await main(['--only', 'pinned', '--force'])
  assert.ok(commonsCalls.length > forced, '--force must refetch')
})

test.after(() => { for (const x of [img, commons, wiki]) { x.s.closeAllConnections?.(); x.s.close() } })
