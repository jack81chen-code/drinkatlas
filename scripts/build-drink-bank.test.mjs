// Run: npm run test:bank
import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyLicense, isRasterPhotoName, sanitizeCredit, shortSummary, slugify, stripHtml } from './build-drink-bank.js'

test('svg files are never image candidates', () => {
  for (const n of ['Flag_of_Ireland.svg', 'Map.SVG', 'Logo.svg.png', 'Icon.svg.webp', 'x.gif', 'y.tif'])
    assert.equal(isRasterPhotoName(n), false, n)
  for (const n of ['Pint.jpg', 'Bottle.JPEG', 'Glass.png', 'Beer.webp']) assert.equal(isRasterPhotoName(n), true, n)
})

test('stripHtml removes every tag, including entity-encoded ones', () => {
  assert.equal(stripHtml('<a href="//x" title="t">Jane &amp; <span class="y">Co</span></a>'), 'Jane & Co')
  assert.equal(stripHtml('<div>One</div><br/>Two'), 'One, Two')
  assert.equal(stripHtml('&lt;b&gt;bold&lt;/b&gt; &lt;script&gt;alert(1)&lt;/script&gt;'), 'bold alert(1)')
  assert.equal(stripHtml('&amp;lt;i&amp;gt;x'), '&lt;i&gt;x') // double-encoded stays inert text, never a tag
  assert.doesNotMatch(stripHtml('a <b>b</b> &#60;i&#62;c&#60;/i&#62;'), /[<>]/)
})

test('sanitizeCredit cleans every field and drops non-http links', () => {
  const c = sanitizeCredit({
    author: '<a href="x">Bob</a>',
    license: 'CC BY-SA <b>4.0</b>',
    licenseUrl: 'javascript:alert(1)',
    source: 'https://commons.wikimedia.org/wiki/File:A.jpg',
    file: 'File:A.jpg',
    attribution: '"A", by <span>Bob</span>',
  })
  assert.equal(c.author, 'Bob')
  assert.equal(c.license, 'CC BY-SA 4.0')
  assert.equal(c.licenseUrl, null)
  assert.equal(c.attribution, '"A", by Bob')
  for (const v of Object.values(c)) if (typeof v === 'string') assert.doesNotMatch(v, /[<>]/)
})

test('only PD, CC0, CC-BY and CC-BY-SA are accepted', () => {
  const ok = (n) => classifyLicense({ LicenseShortName: { value: n } }).ok
  for (const n of ['CC BY-SA 4.0', 'CC BY 2.0', 'CC0', 'Public domain', 'PD-old-70']) assert.equal(ok(n), true, n)
  for (const n of ['CC BY-NC 2.0', 'CC BY-ND 4.0', 'CC BY-NC-SA 3.0', 'GFDL', 'Fair use', 'Attribution', '']) assert.equal(ok(n), false, n)
})

test('summary does not split after St.', () => {
  assert.match(shortSummary("It began at St. James's Gate in 1759. Second. Third."), /St\. James's Gate in 1759\. Second\.$/)
})

test('slugify', () => assert.equal(slugify('Chūhai Lemon (Tokyo) & Co'), 'chuhai-lemon-tokyo-and-co'))
