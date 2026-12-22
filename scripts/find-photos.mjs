// Find Wikimedia Commons photos for drinks that have none. Run from the repo root, on your own computer.
//   1. node scripts/find-photos.mjs                          search, then open photo-review/index.html and pick
//   2. node scripts/find-photos.mjs apply photo-picks.json   download the picks and add them to the game
// Needs Node 18 or later, and `npm install` once (step 2 uses sharp).
// Search results are cached in photo-review/candidates.json, so you can stop and run step 1 again at any time.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BANK = path.join(ROOT, 'src/data/drinks.json')
const SEED = path.join(ROOT, 'data/seed-drinks.csv')
const IMAGES = path.join(ROOT, 'public/drinks')
const OUT = path.join(ROOT, 'photo-review')
const CACHE = path.join(OUT, 'candidates.json')
const UA = `DrinkAtlasPhotoFinder/1.0 (hobby game; contact: ${process.env.WIKI_CONTACT || 'not set'})`
const PAUSE = Number(process.env.PAUSE_MS ?? 2000)

// Files already rejected because they show the wrong thing.
const REJECTED = new Set(['File:Jiugui.jpg', 'File:Red Brick porter (6175146624).jpg'])

const QUERIES = {
'baijiu-maotai':['Kweichow Moutai bottle','Moutai baijiu'],'limoncello':['limoncello bottle','limoncello glass'],'niagara-icewine':['Inniskillin icewine','Niagara icewine bottle'],'vermouth-di-torino':['Carpano Antica Formula','vermouth di Torino bottle'],'fino-sherry':['Tio Pepe bottle','fino sherry glass'],'london-porter':['London porter beer glass','Fuller\'s London Porter'],

'asturian-sidra':['sidra asturiana','Asturian cider pouring'],'english-perry':['perry pear drink','perry bottle Herefordshire'],'green-chartreuse':['Chartreuse verte bottle','Chartreuse liqueur'],'hard-seltzer':['White Claw can','hard seltzer'],'alkoholfrei-weissbier':['alkoholfreies Weißbier','non-alcoholic wheat beer'],'medovukha':['медовуха','mead bottle Russia'],'lithuanian-midus':['midus','Lithuanian mead'],'benedictine':['Bénédictine D.O.M.','Benedictine liqueur'],'pina-colada-can':['piña colada','pina colada cocktail glass'],'kerala-toddy':['kallu shop Kerala','toddy tapper coconut'],'goan-feni':['Goan feni','cashew feni'],'georgian-qvevri-wine':['qvevri','Georgian wine qvevri'],'rhum-agricole':['rhum agricole','Martinique rum'],'napa-cabernet':['Napa Valley vineyard','Cabernet Sauvignon Napa'],'umqombothi':['umqombothi','South African traditional beer'],'marula-cream-liqueur':['Amarula','marula fruit liqueur'],'togwa':['togwa','Tanzanian drink'],'bissap-hibiscus':['bissap','hibiscus drink Senegal'],'armenian-brandy':['Ararat brandy','Armenian cognac'],'balinese-brem':['brem Bali','Balinese rice wine'],'marlborough-sauvignon-blanc':['Marlborough vineyard','New Zealand Sauvignon Blanc'],'barossa-shiraz':['Barossa Valley vineyard','Barossa Shiraz bottle'],'norwegian-aquavit':['Linie aquavit','akevitt'],'swedish-punsch':['punsch','Swedish punsch'],'bulgarian-rakia':['rakia','Bulgarian rakia'],'greek-ouzo':['ouzo','Ouzo Plomari'],'pastis':['Ricard pastis','pastis glass'],'campbeltown-single-malt':['Springbank distillery','Glen Scotia distillery Campbeltown'],
'japanese-rice-lager':['Sapporo beer','Sapporo Black Label'],'taiwan-beer':['Taiwan Beer','Taiwan Beer bottle'],'singha-beer':['Singha beer','Singha bottle'],'munich-hefeweizen':['Weizenbier glass','Hefeweizen'],'san-miguel-pale-pilsen':['San Miguel Pale Pilsen','San Miguel beer bottle'],'westmalle-dubbel':['Westmalle Dubbel','Westmalle abbey'],'rioja-reserva':['Rioja Reserva','Rioja wine bottle'],'willamette-pinot-noir':['Willamette Valley Pinot noir','Willamette Valley vineyard'],'hunter-valley-semillon':['Hunter Valley vineyard','Hunter Valley Semillon'],'chilean-carmenere':['Carmenere','Carmenere grapes Chile'],'commandaria':['Commandaria','Commandaria wine Cyprus'],'santorini-vinsanto':['Vinsanto','Santorini vineyard kouloura'],'rutherglen-muscat':['Rutherglen vineyard','Rutherglen muscat'],'normandy-cidre':['cidre bouché','cidre Normandie bouteille'],'new-england-cider':['hard cider New England','Vermont cider'],'tasmanian-cider':['Tasmanian cider','Tasmania apple orchard'],'elgin-cider':['Elgin apple orchard','Elgin Valley cider'],'welsh-metheglin':['metheglin','mead spiced bottle'],'finnish-sima':['sima Finnish mead','Vappu sima'],'iqhilika-mead':['iQhilika mead','mead South Africa'],'mongolian-airag':['airag','kumis fermented mare milk'],'nigerian-pito':['pito Nigeria','sorghum beer Nigeria'],'japanese-doburoku':['doburoku','doburoku matsuri'],'assam-apong':['apong rice beer','Mising apong'],'kavalan-whisky':['Kavalan whisky','Kavalan Distillery'],'irish-pot-still-whiskey':['Midleton distillery','Redbreast whiskey'],'sri-lankan-coconut-arrack':['coconut arrack','Sri Lanka arrack bottle'],'ghanaian-akpeteshie':['akpeteshie','Ghana palm wine spirit'],'unicum':['Unicum','Unicum bottle'],'maraschino-zadar':['Maraschino liqueur','Luxardo Maraschino'],'veracruz-coffee-liqueur':['Kahlua','coffee liqueur bottle'],'texas-ranch-water':['ranch water','tequila lime sparkling water'],'canned-caipirinha':['caipirinha','caipirinha glass'],'canadian-caesar-rtd':['Caesar cocktail','Bloody Caesar Canada'],'australian-hard-lemonade':['hard lemonade','Vodka Cruiser can'],'korean-sikhye':['sikhye','sikhye Korean drink'],'jaljeera':['jaljeera','jal jeera drink'],'bandung':['bandung drink rose milk','air bandung'],'thai-cha-yen':['Thai iced tea','cha yen']}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const readBank = () => JSON.parse(fs.readFileSync(BANK, 'utf8'))
const strip = (h) => (h ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim()
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const freeLicence = (l) => /^(CC0|CC[ -]BY|Public domain|PD)/i.test(l) && !/\b(NC|ND)\b/i.test(l)

async function request(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    let wait = 15000 * (attempt + 1)
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60000) })
      if (res.ok) return res
      wait = Math.max(wait, Number(res.headers.get('retry-after') || 0) * 1000)
      console.log(`  Wikimedia answered ${res.status}`)
    } catch (e) {
      console.log(`  ${e.message}`)
    }
    if (attempt < 3) await sleep(wait)
  }
  return null
}

async function api(params) {
  const res = await request('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', action: 'query', ...params }))
  if (!res) return null
  try {
    const json = await res.json()
    if (json.error) console.log(`  ${json.error.code}`)
    return json.error ? null : json
  } catch {
    return null
  }
}

const IMAGE_PROPS = { prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime' }

async function search(query) {
  const json = await api({ generator: 'search', gsrsearch: query, gsrnamespace: '6', gsrlimit: '20', iiurlwidth: '320', ...IMAGE_PROPS })
  if (!json) return null
  return Object.values(json.query?.pages ?? {})
    .sort((a, b) => a.index - b.index)
    .flatMap((p) => {
      const ii = p.imageinfo?.[0]
      const licence = strip(ii?.extmetadata?.LicenseShortName?.value)
      if (!ii || REJECTED.has(p.title) || !/image\/(jpeg|png|webp)/.test(ii.mime) || ii.width < 500 || !freeLicence(licence)) return []
      return [{ file: p.title, thumb: ii.thumburl, page: ii.descriptionurl, licence, author: strip(ii.extmetadata?.Artist?.value).slice(0, 80) }]
    })
}

function writePage(drinks, cache) {
  const sections = drinks
    .map((d) => {
      const list = cache[d.id] ?? []
      const cards = list
        .map(
          (c) => `<label><input type="radio" name="${esc(d.id)}" value="${esc(c.file)}"><img loading="lazy" src="${esc(c.thumb)}" alt="">
<span>${esc(c.file.slice(5))}</span><small>${esc(c.licence)} · ${esc(c.author)} · <a href="${esc(c.page)}" target="_blank" rel="noreferrer">view</a></small></label>`,
        )
        .join('')
      return `<h2>${esc(d.name)} <small>${esc(d.style)}, ${esc(d.country)}</small></h2><div>${cards || '<p>No candidates yet.</p>'}</div>`
    })
    .join('\n')
  fs.writeFileSync(
    path.join(OUT, 'index.html'),
    `<!doctype html><meta charset="utf-8"><title>Pick drink photos</title>
<style>body{font:14px system-ui,sans-serif;margin:16px 16px 80px}div{display:flex;flex-wrap:wrap;gap:10px}label{width:220px;border:2px solid #ccc;border-radius:8px;padding:6px;cursor:pointer}
label:has(:checked){border-color:#d97706;background:#fef3c7}img{width:100%;height:220px;object-fit:contain}span,small{display:block;overflow-wrap:anywhere}button{position:fixed;bottom:16px;right:16px;padding:14px 20px;font-size:16px}</style>
<p>Choose at most one photo per drink. Skip a drink if no photo clearly shows it. Your picks are lost if you reload, so save them before you close the page.</p>
${sections}
<button>Save picks</button>
<script>
const button = document.querySelector('button')
addEventListener('change', () => (button.textContent = 'Save picks (' + document.querySelectorAll('input:checked').length + ')'))
button.onclick = () => {
  const picks = Object.fromEntries([...document.querySelectorAll('input:checked')].map((i) => [i.name, i.value]))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(picks, null, 2)], { type: 'application/json' }))
  a.download = 'photo-picks.json'
  a.click()
}
</script>`,
  )
}

async function find() {
  fs.mkdirSync(OUT, { recursive: true })
  const drinks = readBank().filter((d) => !d.image)
  const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {}
  let failures = 0
  for (const [i, d] of drinks.entries()) {
    if (cache[d.id]) continue
    const seen = new Map()
    let failed = false
    for (const query of QUERIES[d.id] ?? [`${d.name.replace(/\(.*?\)/g, '').trim()} bottle`, d.style]) {
      if (seen.size >= 6) break
      const found = await search(query)
      await sleep(PAUSE)
      if (!found) failed = true
      else for (const c of found) seen.set(c.file, c)
    }
    if (failed && !seen.size) {
      console.log(`${i + 1}/${drinks.length} ${d.id}: search failed, will retry next run`)
      if (++failures >= 3) {
        console.log('Stopping: Wikimedia is refusing requests. Wait an hour, then run this again. Progress is saved.')
        break
      }
      continue
    }
    failures = 0
    cache[d.id] = [...seen.values()].slice(0, 8)
    fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1))
    console.log(`${i + 1}/${drinks.length} ${d.id}: ${cache[d.id].length} candidates`)
  }
  writePage(drinks, cache)
  console.log(`\nOpen this file in your browser: ${path.join(OUT, 'index.html')}`)
}

function parseLine(line) {
  const cells = ['']
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted && c === '"' && line[i + 1] === '"') cells[cells.length - 1] += line[++i]
    else if (c === '"') quoted = !quoted
    else if (c === ',' && !quoted) cells.push('')
    else cells[cells.length - 1] += c
  }
  return cells
}
const toCell = (v) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** Remember the chosen file in the seed CSV (column 10, commons_file), so rebuilding the bank keeps it. */
function saveToSeed(id, file) {
  const lines = fs.readFileSync(SEED, 'utf8').split('\n')
  const i = lines.findIndex((l) => l.startsWith(`${id},`))
  if (i < 0) return
  const eol = lines[i].endsWith('\r') ? '\r' : ''
  const cells = parseLine(lines[i].replace(/\r$/, ''))
  while (cells.length < 10) cells.push('')
  cells[9] = file
  lines[i] = cells.map(toCell).join(',') + eol
  fs.writeFileSync(SEED, lines.join('\n'))
}

async function apply(picksFile) {
  const { default: sharp } = await import('sharp')
  const picks = JSON.parse(fs.readFileSync(picksFile, 'utf8'))
  fs.mkdirSync(IMAGES, { recursive: true })
  let added = 0
  for (const [id, file] of Object.entries(picks)) {
    const bank = readBank()
    const drink = bank.find((d) => d.id === id) // ids not in the bank are ignored, so an id can never become a file path
    if (!drink || drink.image) continue
    const json = await api({ titles: file, iiurlwidth: '960', ...IMAGE_PROPS })
    const ii = Object.values(json?.query?.pages ?? {})[0]?.imageinfo?.[0]
    const meta = ii?.extmetadata ?? {}
    const licence = strip(meta.LicenseShortName?.value)
    if (!ii || !freeLicence(licence)) {
      console.log(`${id}: skipped (${ii ? `licence ${licence || 'unknown'}` : 'no file information'})`)
      continue
    }
    const res = await request(ii.thumburl || ii.url)
    if (!res) {
      console.log(`${id}: download failed, run the same command again later`)
      continue
    }
    try {
      await sharp(Buffer.from(await res.arrayBuffer())).rotate().resize({ width: 600, withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(IMAGES, `${id}.webp`))
    } catch (e) {
      console.log(`${id}: could not convert (${e.message})`)
      continue
    }
    const author = strip(meta.Artist?.value).slice(0, 240) || null
    const rawUrl = strip(meta.LicenseUrl?.value)
    const licenseUrl = /^https?:\/\//.test(rawUrl) ? rawUrl : null
    const title = file.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '')
    drink.image = `/drinks/${id}.webp`
    drink.imageCredit = {
      author,
      license: licence,
      licenseUrl,
      source: ii.descriptionurl,
      file,
      attribution: `"${title}", ${author ? `by ${author}, ` : ''}${licence}${licenseUrl ? ` (${licenseUrl})` : ''}, via Wikimedia Commons`,
    }
    fs.writeFileSync(BANK, JSON.stringify(bank, null, 2) + '\n')
    saveToSeed(id, file)
    added++
    console.log(`${id}: added (${licence})`)
    await sleep(PAUSE)
  }
  console.log(`\n${added} photos added. Now run: npm run validate:data && npm run build`)
}

const [command, picksFile] = process.argv.slice(2)
if (command === 'apply' && picksFile) await apply(picksFile)
else if (!command) await find()
else console.log('Usage: node scripts/find-photos.mjs [apply photo-picks.json]')
