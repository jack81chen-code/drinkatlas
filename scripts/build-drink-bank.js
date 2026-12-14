#!/usr/bin/env node
/**
 * Build the GeoTerroir drink bank from Wikipedia + Wikimedia Commons.
 *
 *   node scripts/build-drink-bank.js [--limit N] [--only id] [--force] [--dry-run] [--min-width 800]
 *
 * Input   data/seed-drinks.csv   id,name,family,wikipedia_title,abv,glass,color,lat,lng,commons_file  (only name + family required)
 *         commons_file (optional, e.g. "File:Guinness_pint.jpg"): use exactly that Commons file and skip Wikipedia image discovery
 * Output  src/data/drinks.json   merged with what is already there (curated fields are never overwritten)
 *         public/drinks/{id}.webp   600px wide, only for images with a verified free licence
 *         data/needs-review.csv  one row per drink that has a problem you need to look at
 *
 * Set WIKI_CONTACT (an email or URL) so Wikimedia can reach you if the script misbehaves.
 */
import { readFile, writeFile, mkdir, copyFile, access } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { continentFor } from '../src/lib/continent.js'

const ROOT = process.env.GT_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PATHS = {
  seed: path.join(ROOT, 'data/seed-drinks.csv'),
  review: path.join(ROOT, 'data/needs-review.csv'),
  json: path.join(ROOT, 'src/data/drinks.json'),
  families: path.join(ROOT, 'src/data/families.js'),
  images: path.join(ROOT, 'public/drinks'),
}

// Overridable so the script can be tested against a local mock server.
const WIKI_API = process.env.WIKI_API || 'https://en.wikipedia.org/w/api.php'
const COMMONS_API = process.env.COMMONS_API || 'https://commons.wikimedia.org/w/api.php'
const REQUEST_DELAY_MS = Number(process.env.WIKI_DELAY_MS ?? 250)
const USER_AGENT = `GeoTerroirDrinkBank/1.0 (hobby game data build; contact: ${process.env.WIKI_CONTACT || 'not set'})`

const REQUEST_TIMEOUT_MS = Number(process.env.WIKI_TIMEOUT_MS ?? 10000) // per fetch() attempt, headers and body
const IMAGE_WIDTH = 600
const FETCH_WIDTH = 1280 // thumbnail size requested from Commons before our own resize
const MAX_IMAGE_CANDIDATES = 10 // first N non-SVG photo files per page
const JUNK_FILENAME = /(logo|icon|flag|map|symbol|coat[ _]of|crest|commons-|wiki|stub|ambox|question|diagram|chart|label|signature|portrait|poster)/i

// ---------------------------------------------------------------------------
// Small pure helpers (exported for tests)
// ---------------------------------------------------------------------------

export function slugify(s) {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell); cell = ''
      rows.push(row); row = []
    } else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }

  const clean = rows.filter((r) => r.some((x) => x.trim() !== '') && !r[0].trim().startsWith('#'))
  if (!clean.length) return []
  const header = clean[0].map((h) => h.trim().toLowerCase())
  return clean.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])))
}

export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = String(v ?? '')
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\n') + '\n'
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const stripTags = (s) => s.replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]*>/g, '')
const decodeEntities = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })

/**
 * Plain text from Commons metadata. Tags are stripped, entities decoded, then tags stripped
 * AGAIN so entity-encoded markup (&lt;b&gt;) cannot come back as tags. Stray < and > are dropped.
 */
export function stripHtml(html = '') {
  return stripTags(decodeEntities(stripTags(String(html))))
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Make every string in an imageCredit tag-free and every link http(s) before it is written. */
export function sanitizeCredit(c) {
  if (!c || typeof c !== 'object') return c
  const url = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? stripHtml(u) : null)
  return {
    ...c,
    author: c.author ? stripHtml(c.author) || null : null,
    license: stripHtml(c.license ?? ''),
    licenseUrl: url(c.licenseUrl),
    source: url(c.source),
    file: stripHtml(c.file ?? ''),
    attribution: stripHtml(c.attribution ?? ''),
  }
}

/**
 * Accept only Public Domain, CC0, CC-BY and CC-BY-SA (any version).
 * NC, ND, GFDL-only, fair use and unknown licences are rejected.
 */
export function classifyLicense(meta = {}) {
  const val = (k) => stripHtml(meta[k]?.value ?? '')
  const name = val('LicenseShortName') || val('License') || val('UsageTerms')
  const lower = name.toLowerCase()
  const url = val('LicenseUrl')
  const rejected = /\b(nc|nd)\b|non-?commercial|no-?deriv|fair use|copyrighted|gfdl|all rights reserved/.test(lower)
  const free = /public domain|^pd\b|^pd-|cc0|\bcc[ -]?by\b/.test(lower)
  const kind = /public domain|^pd\b|^pd-|cc0/.test(lower) ? 'public-domain' : 'cc-by'
  return { ok: !rejected && free, name, url, kind }
}

/** Pull origin-ish fields out of the lead-section wikitext (usually the infobox). */
export function parseInfobox(wikitext = '') {
  const fields = {}
  for (const m of wikitext.matchAll(/^\s*\|\s*([a-z_ ]+?)\s*=\s*(.*)$/gim)) {
    const key = m[1].trim().toLowerCase().replace(/ /g, '_')
    if (!(key in fields) && m[2].trim()) fields[key] = m[2].trim()
  }
  const pick = (keys) => keys.map((k) => fields[k]).find(Boolean) || ''
  const regionRaw = pick(['origin', 'place_of_origin', 'origin_place', 'region', 'location', 'area', 'country_of_origin'])
  const countryRaw = pick(['country_of_origin', 'country', 'origin_country', 'countries'])
  const link = (raw) => {
    const m = raw.match(/\[\[(?!File:|Image:)([^\]|#]+)/i)
    return m ? m[1].trim() : ''
  }
  return {
    region: wikiToText(regionRaw),
    country: wikiToText(countryRaw),
    placeLink: link(regionRaw) || link(countryRaw),
  }
}

export function wikiToText(s = '') {
  return s
    .replace(/<!--.*?-->/gs, '')
    .replace(/<ref[^>/]*\/>/gi, '')
    .replace(/<ref[^>]*>.*?<\/ref>/gis, '')
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/\{\{\s*(?:flag(?:country|u|icon)?|flagicon)\s*\|\s*([^}|]+)[^}]*\}\}/gi, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,;\s]+|[,;\s]+$/g, '')
    .trim()
}

/** First `n` sentences, capped in length, from a plain-text Wikipedia extract. */
export function shortSummary(extract = '', n = 2, max = 420) {
  const text = extract.replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim()
  const sentences = []
  for (const piece of text.split(/(?<=[.!?])\s+(?=[A-Z"\u201C\u00C0-\u00DE])/)) {
    const prev = sentences[sentences.length - 1]
    if (prev && /\b(St|Ste|Mt|Dr|Mr|Mrs|Ms|No|Jr|Sr|Fr|ca?|vs|approx)\.$/.test(prev)) sentences[sentences.length - 1] = `${prev} ${piece}`
    else sentences.push(piece)
  }
  let out = ''
  for (const sentence of sentences.slice(0, n)) {
    if ((out + sentence).length > max && out) break
    out += (out ? ' ' : '') + sentence
  }
  return (out || text).trim().slice(0, max)
}

export function buildAttribution({ title, author, license, licenseUrl }) {
  const parts = [`"${title}"`]
  if (author) parts.push(`by ${author}`)
  parts.push(license + (licenseUrl ? ` (${licenseUrl})` : ''))
  return parts.join(', ') + ', via Wikimedia Commons'
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * One fetch() attempt, aborted by an AbortController after timeoutMs. The timer stays armed until the whole
 * body is read, so a connection that stalls mid-download cannot hang the script either.
 */
async function fetchWithTimeout(url, timeoutMs) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(new Error(`timed out after ${timeoutMs} ms: ${url}`)), timeoutMs)
  try {
    const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: '*/*' }, signal: ctrl.signal })
    const body = Buffer.from(await res.arrayBuffer())
    return { ok: res.ok, status: res.status, retryAfter: res.headers.get('retry-after'), body }
  } catch (e) {
    throw ctrl.signal.aborted ? ctrl.signal.reason : e
  } finally {
    clearTimeout(timer)
  }
}

export async function getWithRetry(url, tries = 4, { timeoutMs = REQUEST_TIMEOUT_MS, delayMs = REQUEST_DELAY_MS } = {}) {
  let lastErr
  for (let attempt = 0; attempt < tries; attempt++) {
    await sleep(delayMs)
    try {
      const res = await fetchWithTimeout(url, timeoutMs)
      if (res.ok) return { status: res.status, buffer: res.body, json: () => JSON.parse(res.body.toString('utf8')) }
      if (res.status === 429 || res.status >= 500) {
        const wait = Number(res.retryAfter) * 1000 || 1000 * 2 ** attempt
        lastErr = new Error(`HTTP ${res.status} for ${url}`)
        await sleep(wait)
        continue
      }
      throw new Error(`HTTP ${res.status} for ${url}`)
    } catch (e) {
      if (e.message.startsWith('HTTP 4')) throw e
      lastErr = e
      if (attempt < tries - 1) await sleep(Math.min(1000 * 2 ** attempt, 8000))
    }
  }
  throw lastErr
}

async function api(base, params) {
  const url = new URL(base)
  const all = { action: 'query', format: 'json', formatversion: 2, ...params }
  for (const [k, v] of Object.entries(all)) url.searchParams.set(k, v)
  const json = (await getWithRetry(url)).json()
  if (json.error) throw new Error(`${json.error.code}: ${json.error.info}`)
  return json
}

// ---------------------------------------------------------------------------
// Wikipedia / Commons lookups
// ---------------------------------------------------------------------------

async function pageQuery(title) {
  const json = await api(WIKI_API, {
    redirects: 1,
    titles: title,
    prop: 'extracts|coordinates|pageprops|pageimages|images|info',
    exintro: 1,
    explaintext: 1,
    exsentences: 4,
    coprimary: 'primary',
    colimit: 5,
    piprop: 'name',
    ppprop: 'disambiguation',
    imlimit: 60,
    inprop: 'url',
  })
  const page = json.query?.pages?.[0]
  return page && !page.missing && !page.invalid ? page : null
}

async function resolvePage(row) {
  const direct = await pageQuery(row.wikipedia_title || row.name)
  if (direct) return { page: direct, viaSearch: false }
  const found = await api(WIKI_API, { list: 'search', srsearch: row.name, srlimit: 1, srnamespace: 0 })
  const top = found.query?.search?.[0]?.title
  if (!top) return { page: null, viaSearch: false }
  return { page: await pageQuery(top), viaSearch: true }
}

async function leadInfobox(title) {
  const json = await api(WIKI_API, { redirects: 1, titles: title, prop: 'revisions', rvprop: 'content', rvslots: 'main', rvsection: 0 })
  const content = json.query?.pages?.[0]?.revisions?.[0]?.slots?.main?.content
  return parseInfobox(content || '')
}

async function coordsOf(title) {
  const json = await api(WIKI_API, { redirects: 1, titles: title, prop: 'coordinates', coprimary: 'primary', colimit: 1 })
  return earthCoord(json.query?.pages?.[0]?.coordinates)
}

function earthCoord(list) {
  const c = (list || []).find((x) => !x.globe || x.globe === 'earth')
  return c && Number.isFinite(c.lat) && Number.isFinite(c.lon) ? { lat: round(c.lat), lng: round(c.lon) } : null
}
const round = (n) => Math.round(n * 1e4) / 1e4

const upperFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/** Photos only: jpg, png or webp. Any .svg (logos, maps, icons), including "x.svg.png" renders, is excluded. */
export const isRasterPhotoName = (n) => /\.(jpe?g|png|webp)$/i.test(n) && !/\.svg\b/i.test(n)

/** "File:Guinness_pint.jpg", "Guinness pint.jpg" or a commons.wikimedia.org/wiki/File:... URL -> "Guinness pint.jpg" */
export function normalizeCommonsFile(v = '') {
  let n = String(v).trim()
  try { n = decodeURIComponent(n.replace(/^https?:\/\/commons\.wikimedia\.org\/wiki\//i, '')) } catch { /* keep as is */ }
  return upperFirst(n.replace(/^(file|image):/i, '').replace(/_/g, ' ').trim())
}

/** Checks the named Commons files in order and returns the first one that is a big-enough photo under an accepted licence. */
async function pickFreeCommonsFile(candidates, minWidth) {
  // Querying Commons (not Wikipedia) means locally uploaded "fair use" files simply come back missing.
  const json = await api(COMMONS_API, {
    titles: candidates.map((n) => `File:${n}`).join('|'),
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: FETCH_WIDTH,
    iiextmetadatafilter: 'LicenseShortName|License|LicenseUrl|UsageTerms|Artist|Credit|ObjectName',
  })
  const byTitle = new Map((json.query?.pages || []).map((p) => [upperFirst(p.title.replace(/^File:/i, '')), p]))

  const rejected = []
  for (const name of candidates) {
    const p = byTitle.get(name)
    const ii = p?.imageinfo?.[0]
    if (!ii) { rejected.push(`${name}: not on Commons`); continue }
    if (!/^image\/(jpeg|png|webp)$/.test(ii.mime)) { rejected.push(`${name}: ${ii.mime}`); continue }
    if ((ii.width || 0) < minWidth) { rejected.push(`${name}: only ${ii.width}px wide`); continue }
    const lic = classifyLicense(ii.extmetadata)
    if (!lic.ok) { rejected.push(`${name}: licence "${lic.name || 'unknown'}"`); continue }

    const meta = ii.extmetadata || {}
    const credit = stripHtml(meta.Credit?.value)
    const author = stripHtml(meta.Artist?.value) || (/^(own work|self[- ]published|unknown|n\/a)\b/i.test(credit) ? '' : credit)
    const title = stripHtml(meta.ObjectName?.value) || name.replace(/\.[^.]+$/, '')
    return {
      image: {
        file: `File:${name}`,
        downloadUrl: ii.thumburl || ii.url,
        sourceUrl: ii.descriptionurl || `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name.replace(/ /g, '_'))}`,
        author: author.slice(0, 240),
        license: lic.name,
        licenseUrl: lic.url,
        licenseKind: lic.kind,
        attribution: buildAttribution({ title, author: author.slice(0, 240), license: lic.name, licenseUrl: lic.url }),
      },
    }
  }
  return { reason: rejected.slice(0, 6).join('; ') || 'no usable candidates' }
}

/** First photo on the page that is on Commons, big enough, and under an accepted licence (first 10 non-SVG candidates only). */
async function findFreeImage(page, minWidth) {
  const names = []
  if (page.pageimage) names.push(page.pageimage.replace(/_/g, ' '))
  for (const im of page.images || []) names.push(im.title.replace(/^File:/i, ''))
  const candidates = [...new Set(names.map(upperFirst))]
    .filter((n) => isRasterPhotoName(n) && !JUNK_FILENAME.test(n))
    .slice(0, MAX_IMAGE_CANDIDATES)
  if (!candidates.length) return { reason: 'no candidate images on page' }
  return pickFreeCommonsFile(candidates, minWidth)
}

/** The exact Commons file named in the CSV's commons_file column. No Wikipedia image discovery, no fallback. */
async function findCommonsFile(commonsFile, minWidth) {
  const name = normalizeCommonsFile(commonsFile)
  if (!isRasterPhotoName(name)) return { reason: `commons_file "${commonsFile}" is not a jpg, png or webp photo (SVG is never used)` }
  return pickFreeCommonsFile([name], minWidth)
}

async function downloadAsWebp(url, outFile) {
  const buf = (await getWithRetry(url)).buffer
  await sharp(buf)
    .rotate()
    .resize({ width: IMAGE_WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(outFile)
}

// ---------------------------------------------------------------------------
// Entry assembly
// ---------------------------------------------------------------------------

const isComplete = (e) =>
  e.origin &&
  e.sensory &&
  Array.isArray(e.clues) &&
  e.clues.length === 3 &&
  typeof e.abv === 'number' &&
  e.style

function newEntry(row, id) {
  const abv = row.abv === '' ? null : Number(row.abv)
  return {
    id,
    name: row.name,
    family: row.family,
    style: '',
    abv: Number.isFinite(abv) ? abv : null,
    glass: row.glass || 'tumbler',
    color: /^#[0-9a-f]{6}$/i.test(row.color) ? row.color : '#c78a2c',
    foam: false,
    sensory: null,
    clues: [],
    country: '',
    region: '',
    origin: null,
    story: '',
    image: null,
  }
}

/** Fills entry.image/imageCredit: from the CSV's exact commons_file if given, otherwise from the Wikipedia page. */
async function attachImage(entry, id, row, page, opts, issues, notes) {
  const found = row.commons_file
    ? await findCommonsFile(row.commons_file, opts.minWidth)
    : page
      ? await findFreeImage(page, opts.minWidth)
      : { reason: 'no Wikipedia page' }
  if (!found.image) {
    issues.push('missing_image')
    notes.push(`image: ${found.reason}`)
    return
  }
  const im = found.image
  if (!opts.dryRun) {
    await mkdir(PATHS.images, { recursive: true })
    await downloadAsWebp(im.downloadUrl, path.join(PATHS.images, `${id}.webp`))
  }
  entry.image = `/drinks/${id}.webp`
  entry.imageCredit = {
    author: im.author || null,
    license: im.license,
    licenseUrl: im.licenseUrl || null,
    source: im.sourceUrl,
    file: im.file,
    attribution: im.attribution,
  }
  if (row.commons_file) notes.push(`image from commons_file ${im.file}`)
  if (!im.author && im.licenseKind === 'cc-by') issues.push('image_author_unknown')
}

async function processRow(row, id, existing, opts, familyIds) {
  const issues = []
  const notes = []
  const entry = existing ? { ...existing } : newEntry(row, id)

  // Manual coordinates in the CSV win over anything fetched.
  const manual = Number.isFinite(parseFloat(row.lat)) && Number.isFinite(parseFloat(row.lng))
  if (manual && !entry.origin) entry.origin = { lat: parseFloat(row.lat), lng: parseFloat(row.lng), precision: 'exact' }

  // Incremental runs: a drink that already has its image credit AND its local .webp is never fetched again (unless --force).
  const hasLocalImage = Boolean(entry.image && entry.imageCredit && (await exists(path.join(PATHS.images, `${id}.webp`))))
  const needImage = opts.force || !hasLocalImage
  const needCoords = !entry.origin
  const needStory = !entry.story
  const needPlace = !entry.region || !entry.country
  if (!needImage && !needCoords && !needStory && !needPlace) return { entry, issues, skipped: true }

  const { page, viaSearch } = await resolvePage(row)
  if (!page) {
    issues.push('page_not_found')
    if (needImage && row.commons_file) await attachImage(entry, id, row, null, opts, issues, notes)
    else if (needImage) issues.push('missing_image')
    if (needCoords) issues.push('missing_coords')
    return { entry, issues: [...new Set(issues)], notes: ['no Wikipedia page; set wikipedia_title in the CSV'] }
  }
  if (viaSearch) {
    issues.push('page_via_search')
    notes.push(`matched by search: ${page.title}`)
  }
  if (page.pageprops && 'disambiguation' in page.pageprops) {
    issues.push('disambiguation_page')
    if (needImage && row.commons_file) await attachImage(entry, id, row, null, opts, issues, notes)
    else if (needImage) issues.push('missing_image')
    if (needCoords) issues.push('missing_coords')
    return { entry, issues: [...new Set(issues)], notes: [`"${page.title}" is a disambiguation page; set wikipedia_title`] }
  }

  entry.wikipedia = { title: page.title, url: page.fullurl }

  // Summary + origin text
  const summary = shortSummary(page.extract)
  if (needStory) {
    if (summary) entry.story = summary
    else issues.push('missing_summary')
  }
  let infobox = { region: '', country: '', placeLink: '' }
  if (needPlace || needCoords) infobox = await leadInfobox(page.title)
  if (!entry.region && infobox.region) entry.region = infobox.region
  if (!entry.country && infobox.country) entry.country = infobox.country

  // Coordinates: the page's own, else the place named in its infobox.
  if (needCoords) {
    let c = earthCoord(page.coordinates)
    if (c) notes.push('coords from the drink page itself')
    else if (infobox.placeLink) {
      c = await coordsOf(infobox.placeLink)
      if (c) notes.push(`coords from linked origin page "${infobox.placeLink}"`)
    }
    if (c) entry.origin = { ...c, precision: 'area' }
    else issues.push('missing_coords')
  }

  if (needImage) await attachImage(entry, id, row, page, opts, issues, notes)

  if (!entry.continent && entry.origin && entry.country) {
    entry.continent = continentFor(entry)
    if (entry.continent) notes.push(`continent set to ${entry.continent} (check it)`)
  }
  if (!('image' in entry)) entry.image = null

  return { entry, issues: [...new Set(issues)], notes }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const o = { force: false, dryRun: false, limit: Infinity, only: null, minWidth: 800 }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--force') o.force = true
    else if (a === '--dry-run') o.dryRun = true
    else if (a === '--limit') o.limit = Number(argv[++i])
    else if (a === '--only') o.only = argv[++i]
    else if (a === '--min-width') o.minWidth = Number(argv[++i])
    else throw new Error(`Unknown option ${a}`)
  }
  return o
}

async function exists(p) {
  try { await access(p); return true } catch { return false }
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (!(await exists(PATHS.seed))) throw new Error(`Missing ${path.relative(ROOT, PATHS.seed)}. Columns: id,name,family,wikipedia_title,abv,glass,color,lat,lng`)

  const familyIds = new Set([...(await readFile(PATHS.families, 'utf8')).matchAll(/id: '([a-z]+)'/g)].map((m) => m[1]))
  const seed = parseCsv(await readFile(PATHS.seed, 'utf8'))
  const existing = (await exists(PATHS.json)) ? JSON.parse(await readFile(PATHS.json, 'utf8')) : []
  const byId = new Map(existing.map((d) => [d.id, d]))

  const reviewRows = []
  const counts = { total: 0, skipped: 0, images: 0, drafts: 0, review: 0 }
  const rows = seed.filter((r) => r.name && r.family && (!opts.only || (r.id || slugify(r.name)) === opts.only)).slice(0, opts.limit)

  const seen = new Set()
  for (const row of rows) {
    const id = row.id || slugify(row.name)
    if (seen.has(id)) { console.warn(`Duplicate id "${id}" in CSV, skipping the second one`); continue }
    seen.add(id)
    counts.total++
    process.stdout.write(`[${counts.total}/${rows.length}] ${row.name} ... `)
    if (!familyIds.has(row.family)) {
      console.log(`unknown family "${row.family}", skipped`)
      reviewRows.push({ id, name: row.name, family: row.family, issues: 'unknown_family', notes: `valid: ${[...familyIds].join(' ')}`, wikipedia_url: '' })
      continue
    }
    let result
    try {
      result = await processRow(row, id, byId.get(id), opts, familyIds)
    } catch (e) {
      console.log(`ERROR ${e.message}`)
      reviewRows.push({ id, name: row.name, family: row.family, issues: 'lookup_error', notes: e.message, wikipedia_url: '' })
      continue
    }
    const { entry, issues, notes = [], skipped } = result
    entry.draft = !isComplete(entry) || undefined
    if (!entry.draft) delete entry.draft
    byId.set(id, entry)
    if (skipped) { counts.skipped++; console.log('up to date'); continue }
    if (entry.draft) counts.drafts++
    if (entry.image && entry.imageCredit) counts.images++
    console.log(issues.length ? `needs review (${issues.join(', ')})` : 'ok')
    if (issues.length) {
      reviewRows.push({
        id, name: row.name, family: row.family,
        issues: issues.join(' '),
        wikipedia_url: entry.wikipedia?.url || '',
        notes: notes.join('; '),
      })
    }
  }
  counts.review = reviewRows.length

  // Keep existing order, append new drinks, never drop entries that are not in the CSV.
  for (const d of byId.values()) if (d.imageCredit) d.imageCredit = sanitizeCredit(d.imageCredit)
  const out = [...existing.map((d) => byId.get(d.id)), ...[...byId.values()].filter((d) => !existing.some((e) => e.id === d.id))]

  if (opts.dryRun) {
    console.log('\nDry run: nothing written.')
  } else {
    if (existing.length) await copyFile(PATHS.json, `${PATHS.json}.bak`)
    await mkdir(path.dirname(PATHS.json), { recursive: true })
    await writeFile(PATHS.json, JSON.stringify(out, null, 2) + '\n')
    await writeFile(PATHS.review, toCsv(reviewRows, ['id', 'name', 'family', 'issues', 'wikipedia_url', 'notes']))
  }

  console.log(`\n${counts.total} seed rows: ${counts.skipped} already complete, ${counts.images} with a free image, ${counts.drafts} drafts (missing clues/sensory/ABV/origin), ${counts.review} flagged.`)
  if (!opts.dryRun) console.log(`Wrote ${path.relative(ROOT, PATHS.json)} (${out.length} drinks) and ${path.relative(ROOT, PATHS.review)}`)
  return { counts, out, reviewRows }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`\nFailed: ${e.message}`)
    process.exit(1)
  })
}
