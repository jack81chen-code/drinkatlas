import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import countries from '../data/countries.json'
import countryLabels from '../data/country-labels.json'
import { greatCircle } from '../lib/geo.js'
import { KEYS, load, save } from '../lib/storage.js'

// Vite can't infer the worker location from inside the pre-bundled dependency, so point at it.
maplibregl.setWorkerUrl(workerUrl)

// CARTO Positron / Dark Matter vector styles (no API key). Override with VITE_STYLE_LIGHT / VITE_STYLE_DARK,
// e.g. OpenFreeMap: https://tiles.openfreemap.org/styles/positron
const STYLE_URL = {
  light: import.meta.env.VITE_STYLE_LIGHT || 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  dark: import.meta.env.VITE_STYLE_DARK || 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
}

// Default map: bundled Natural Earth country polygons (public domain). No tile server, no network requests, no map API terms.
// The CARTO vector basemap (with region and city labels on reveal) is opt-in: build or run with VITE_MAP_SOURCE=carto.
const OFFLINE = import.meta.env.VITE_MAP_SOURCE !== 'carto' || import.meta.env.VITE_OFFLINE_MAP === '1'
const OFFLINE_COLORS = {
  dark: { bg: '#0b1220', land: '#1e293b', border: '#475569' },
  light: { bg: '#cfe3ee', land: '#f3efe6', border: '#b6a98f' },
}
const offlineStyle = (theme) => ({
  version: 8,
  sources: { countries: { type: 'geojson', data: countries } },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': OFFLINE_COLORS[theme].bg } },
    { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': OFFLINE_COLORS[theme].land } },
    { id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': OFFLINE_COLORS[theme].border, 'line-width': 0.6 } },
  ],
})
const styleFor = (theme) => (OFFLINE ? offlineStyle(theme) : STYLE_URL[theme])

const EMPTY = { type: 'FeatureCollection', features: [] }
const lineFeature = (coords) => ({
  type: 'FeatureCollection',
  features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }],
})

const homeView = () => ({ center: [10, 22], zoom: window.innerWidth < 640 ? 0.3 : 1.3 })

/**
 * Sort a loaded style's layers into the groups the two game states switch between.
 * Written against the Protomaps-schema layers CARTO and similar styles use (source-layer "places",
 * "boundaries", "roads", ...), with id fallbacks.
 *   places     text labels for countries, states/regions and cities: hidden while guessing, shown on reveal
 *   subBorders state and county boundary lines: same
 *   hidden     every other label (water, POI, road names, house numbers) plus roads and buildings: never shown
 * Country borders, coastlines (water edge), rivers and lakes are untouched, so they are visible in both states.
 */
export function classifyLayers(layers) {
  const g = { places: [], zoom: {}, subBorders: [], hidden: [] }
  for (const l of layers) {
    const src = l['source-layer']
    if (l.type === 'symbol') {
      if (src === 'places' || /^place_/.test(l.id)) {
        g.places.push(l.id)
        const kind = /country|continent/.test(l.id) ? 'country' : /state/.test(l.id) ? 'state' : 'city'
        g.zoom[l.id] = { kind, min: l.minzoom ?? 0, max: l.maxzoom ?? 24 }
      }
      else g.hidden.push(l.id)
    } else if (src === 'boundaries' || /^boundary_/.test(l.id)) {
      if (/state|county|province|region|admin_?[3-9]/i.test(l.id)) g.subBorders.push(l.id)
    } else if (src === 'roads' || src === 'buildings' || /^(road_|tunnel_|bridge_|rail|aeroway|building)/.test(l.id)) {
      g.hidden.push(l.id)
    }
  }
  return g
}

// The reveal camera fits both pins, often a world-scale view (zoom ~1.5), where styles normally show no
// place names at all. While revealed we show labels earlier; collision handling keeps them from piling up.
const REVEAL_ZOOM_SHIFT = { country: Infinity, state: 2, city: 2.5 }

function applyLabelState(map, groups, revealed) {
  const set = (ids, on) => {
    for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
  }
  set(groups.hidden, false)
  set(groups.places, revealed)
  set(groups.subBorders, revealed)
  for (const [id, z] of Object.entries(groups.zoom)) {
    if (!map.getLayer(id)) continue
    const min = revealed ? Math.max(0, z.min - REVEAL_ZOOM_SHIFT[z.kind]) : z.min
    map.setLayerZoomRange(id, Math.min(min, z.max), z.max)
  }
}

const LABEL_COLORS = {
  dark: { color: '#cbd5e1', halo: '#0b1220' },
  light: { color: '#475569', halo: '#f3efe6' },
}

/**
 * Offline demo only: the bundled map has no text, and remote label fonts are blocked on artifact pages,
 * so country names are plain HTML placed by projecting each country's label point. Countries are drawn
 * largest first, each only if its name fits inside it at the current zoom and clears labels already placed
 * and the two pins' callouts.
 */
function drawCountryNames(map, layer, theme, pins, loose = false) {
  layer.replaceChildren()
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  const pxPerDeg = (512 * 2 ** map.getZoom()) / 360
  const { color, halo } = LABEL_COLORS[theme]
  const hit = (b, t) => b.x1 < t.x2 && b.x2 > t.x1 && b.y1 < t.y2 && b.y2 > t.y1
  const placedLabels = []
  const pinZones = pins.flatMap((ll) => {
    const p = map.project(ll)
    // Reveal pins carry callout labels, so they keep a wide clear zone. Casual answer pins are small circles.
    return [loose ? { x1: p.x - 24, x2: p.x + 24, y1: p.y - 24, y2: p.y + 24 } : { x1: p.x - 80, x2: p.x + 80, y1: p.y - 34, y2: p.y + 34 }]
  })
  for (const c of countryLabels) {
    const tw = c.name.length * 6.6 + 6
    if (c.span * pxPerDeg < tw * (loose ? 0.4 : 0.85)) continue // Casual guessing: show smaller countries too, the overlap check below keeps labels apart
    for (const shift of [0, 360, -360]) {
      const raw = map.project([c.lng + shift, c.lat])
      // Zoomed in, a country's centre can be off screen while much of the country is still in view. Slide the name to the nearest
      // on-screen spot, as long as that spot is still within the country's own extent (about a third of its width from the centre).
      const p = {
        x: Math.min(w - tw / 2 - 8, Math.max(tw / 2 + 8, raw.x)),
        y: Math.min(h - 18, Math.max(44, raw.y)),
      }
      if (Math.hypot(p.x - raw.x, p.y - raw.y) > c.span * pxPerDeg * 0.35) continue
      // Casual guessing: when an answer pin (and only a pin) sits on the label, nudge the name just below or above the pin instead of
      // dropping it. A name that collides with another name is dropped, never moved, and a nudge must stay well inside the country,
      // so a name is never shown over a neighbouring country.
      let placed = null
      for (const dy of loose ? [0, 30, -30] : [0]) {
        if (dy !== 0 && 30 > c.span * pxPerDeg * 0.35) continue
        const y = p.y + dy
        if (y < 14 || y > h - 14) continue
        const box = { x1: p.x - tw / 2, x2: p.x + tw / 2, y1: y - 7, y2: y + 7 }
        if (placedLabels.some((t) => hit(box, t))) break
        if (!pinZones.some((t) => hit(box, t))) {
          placed = { box, y }
          break
        }
      }
      if (!placed) break
      placedLabels.push(placed.box)
      const el = document.createElement('span')
      el.className = 'gt-country-label'
      el.textContent = c.name
      el.style.cssText = `left:${p.x}px;top:${placed.y}px;color:${color};--halo:${halo}`
      layer.appendChild(el)
      break
    }
  }
}

/** Pin = 44px touch target around a visible dot, plus a floating callout label (empty until reveal). */
function makePin(kind, letter = '') {
  const el = document.createElement('div')
  el.className = `gt-pin-hit ${kind}`
  const dot = document.createElement('div')
  dot.className = `gt-pin ${kind}`
  dot.textContent = letter
  const label = document.createElement('div')
  label.className = 'gt-pin-label'
  el.append(dot, label)
  el.addEventListener('click', (e) => e.stopPropagation()) // tapping the pin itself must not re-place it
  return el
}
/** fitBounds padding that always leaves room for the map itself: on a short (landscape) map the fixed padding would exceed it. */
function fitPadding(map, pad) {
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  const cap = (v, size) => Math.max(8, Math.min(v, Math.floor(size * 0.3)))
  return { top: cap(pad.top, h), bottom: cap(pad.bottom, h), left: cap(pad.left, w), right: cap(pad.right, w) }
}
const setPinLabel = (marker, text) => {
  const l = marker?.getElement().querySelector('.gt-pin-label')
  if (l) l.textContent = text || ''
}

/**
 * Interactive world map.
 *  - canPlace: taps drop/move the guess pin, and the pin can be dragged at any zoom; both call onPick({lat, lng})
 *  - choices: Casual mode. [{lat, lng}] drawn as lettered, tappable pins (A to D); the map frames them and free taps are off
 *  - pin: the pending guess
 *  - reveal: {guess, truth, label} draws the geodesic, shows both pins with callouts and turns map labels on
 */
export default function MapView({ canPlace, choices, pin, onPick, reveal }) {
  const choiceMarkers = useRef([])
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const guessMarker = useRef(null)
  const truthMarker = useRef(null)
  const groupsRef = useRef({ places: [], zoom: {}, subBorders: [], hidden: [] })
  const routeRef = useRef(EMPTY)
  const canPlaceRef = useRef(canPlace)
  const onPickRef = useRef(onPick)
  const revealedRef = useRef(false)
  const hadReveal = useRef(false)
  const drawNamesRef = useRef(() => {})
  const [ready, setReady] = useState(false)
  const [styleEpoch, setStyleEpoch] = useState(0) // bumps whenever a (new) basemap style has loaded
  const [theme, setTheme] = useState(() => (load(KEYS.theme, 'dark') === 'light' ? 'light' : 'dark'))
  const themeRef = useRef(theme)
  const appliedTheme = useRef(theme)

  canPlaceRef.current = canPlace
  onPickRef.current = onPick
  revealedRef.current = !!reveal
  const choicesRef = useRef(null)
  choicesRef.current = choices ?? null // country names are drawn while guessing too
  themeRef.current = theme

  // Create the map once.
  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleFor(appliedTheme.current),
      ...homeView(),
      minZoom: 0,
      maxZoom: 14,
      attributionControl: false, // replaced by the fixed label below
      dragRotate: false,
      pitchWithRotate: false,
    })
    map.touchZoomRotate.disableRotation()
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left')
    if (import.meta.env.DEV) window.__gtMap = map // handy for tests and debugging

    // Runs for the first style and again after every theme switch (setStyle wipes custom layers).
    map.on('style.load', () => {
      groupsRef.current = classifyLayers(map.getStyle().layers)
      if (!map.getSource('route')) map.addSource('route', { type: 'geojson', data: routeRef.current })
      const dark = themeRef.current === 'dark'
      map.addLayer({
        id: 'route-casing',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#000000', 'line-width': 6, 'line-opacity': 0.35 },
      })
      map.addLayer({
        id: 'route',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': dark ? '#fbbf24' : '#b45309', 'line-width': 3, 'line-dasharray': [1.5, 1.5] },
      })
      applyLabelState(map, groupsRef.current, revealedRef.current)
      setStyleEpoch((n) => n + 1)
      setReady(true)
    })

    map.on('click', (e) => {
      if (!canPlaceRef.current) return
      const { lat, lng } = e.lngLat.wrap()
      onPickRef.current({ lat, lng })
    })

    const ro = new ResizeObserver(() => map.resize())
    ro.observe(containerRef.current)
    mapRef.current = map

    return () => {
      ro.disconnect()
      map.remove()
      mapRef.current = null
      guessMarker.current = null
      truthMarker.current = null
      setReady(false)
    }
  }, [])

  // Cursor feedback.
  useEffect(() => {
    const map = mapRef.current
    if (map) map.getCanvas().style.cursor = canPlace ? 'crosshair' : ''
  }, [canPlace, ready])

  // Offline demo: country names on reveal (see drawCountryNames).
  useEffect(() => {
    const map = mapRef.current
    if (!OFFLINE || !map || !ready) return
    const layer = document.createElement('div')
    layer.className = 'gt-country-labels'
    map.getCanvasContainer().appendChild(layer) // before any marker is added, so pins and callouts stay on top
    let raf = 0
    const draw = () => {
      raf = 0
      const casualPins = choicesRef.current
      // Names are always drawn. While guessing, keep them clear of the answer pins (Casual) or of the placed guess pin (Explorer).
      const pins = revealedRef.current
        ? [guessMarker.current, truthMarker.current].filter(Boolean).map((m) => m.getLngLat())
        : casualPins?.length
          ? casualPins.map((c) => ({ lng: c.lng, lat: c.lat }))
          : [guessMarker.current].filter(Boolean).map((m) => m.getLngLat())
      drawCountryNames(map, layer, themeRef.current, pins, !revealedRef.current)
    }
    drawNamesRef.current = () => {
      if (!raf) raf = requestAnimationFrame(draw)
    }
    map.on('move', drawNamesRef.current)
    map.on('resize', drawNamesRef.current)
    return () => {
      map.off('move', drawNamesRef.current)
      map.off('resize', drawNamesRef.current)
      cancelAnimationFrame(raf)
      layer.remove()
      drawNamesRef.current = () => {}
    }
  }, [ready])
  useEffect(() => drawNamesRef.current(), [reveal, theme, styleEpoch, choices, pin])

  // Light / Dark toggle: swap the whole basemap style; the style.load handler restores overlay and label state.
  useEffect(() => {
    save(KEYS.theme, theme)
    const map = mapRef.current
    if (!map || !ready || appliedTheme.current === theme) return
    appliedTheme.current = theme
    map.setStyle(styleFor(theme))
  }, [theme, ready])

  // Blind guess -> labeled reveal.
  useEffect(() => {
    const map = mapRef.current
    if (map && ready) applyLabelState(map, groupsRef.current, !!reveal)
  }, [reveal, ready, styleEpoch])

  // The one guess marker. Draggable while guessing so players can fine-tune before locking in.
  function getGuessMarker() {
    if (!guessMarker.current) {
      const m = new maplibregl.Marker({ element: makePin('guess'), draggable: true })
      m.on('dragend', () => {
        const { lat, lng } = m.getLngLat().wrap()
        onPickRef.current({ lat, lng })
      })
      guessMarker.current = m
    }
    return guessMarker.current
  }

  // Pending guess pin (guess phase).
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || reveal) return
    if (pin && !choices) {
      const m = getGuessMarker().setLngLat([pin.lng, pin.lat]).setDraggable(true).addTo(map)
      setPinLabel(m, '')
    } else {
      guessMarker.current?.remove()
    }
  }, [pin, reveal, ready, choices])

  // Reveal: animate the geodesic and show the true origin.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const setRoute = (data) => {
      routeRef.current = data
      map.getSource('route')?.setData(data) // looked up fresh: the source is recreated on a theme switch
    }

    if (!reveal) {
      setRoute(EMPTY)
      setPinLabel(truthMarker.current, '')
      truthMarker.current?.remove()
      if (hadReveal.current) {
        hadReveal.current = false
        map.flyTo({ ...homeView(), duration: 900 })
      }
      return
    }

    hadReveal.current = true
    const coords = greatCircle(reveal.guess, reveal.truth)
    const start = coords[0]
    const end = coords[coords.length - 1]

    const g = getGuessMarker().setLngLat(start).setDraggable(false).addTo(map)
    setPinLabel(g, 'Your Pin')
    if (!truthMarker.current) truthMarker.current = new maplibregl.Marker({ element: makePin('truth') })
    truthMarker.current.setLngLat(end).addTo(map)
    setPinLabel(truthMarker.current, reveal.label || '')

    const bounds = new maplibregl.LngLatBounds(start, start)
    coords.forEach((c) => bounds.extend(c))
    map.fitBounds(bounds, {
      padding: fitPadding(map, { top: 112, bottom: 64, left: 96, right: 96 }), // top clears the theme toggle above the target callout
      maxZoom: 6,
      duration: 1200,
    })

    let raf
    const t0 = performance.now()
    const step = (t) => {
      const p = Math.min(1, (t - t0) / 1100)
      const n = Math.max(2, Math.ceil(p * coords.length))
      setRoute(lineFeature(coords.slice(0, n)))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [reveal, ready])

  // Casual mode: 4 lettered answer pins, framed on the map. Tapping one picks it (onPick with its coordinates).
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || reveal || !choices?.length) return
    const markers = choices.map((c, i) => {
      const el = makePin('choice', String.fromCharCode(65 + i))
      el.dataset.index = String(i)
      el.setAttribute('role', 'button')
      el.setAttribute('aria-label', `Answer ${String.fromCharCode(65 + i)}`)
      el.tabIndex = 0 // reachable with Tab; Enter or Space picks it
      el.addEventListener('click', () => onPickRef.current({ lat: c.lat, lng: c.lng }))
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onPickRef.current({ lat: c.lat, lng: c.lng })
        }
      })
      return new maplibregl.Marker({ element: el }).setLngLat([c.lng, c.lat]).addTo(map)
    })
    choiceMarkers.current = markers
    const bounds = new maplibregl.LngLatBounds([choices[0].lng, choices[0].lat], [choices[0].lng, choices[0].lat])
    choices.forEach((c) => bounds.extend([c.lng, c.lat]))
    map.fitBounds(bounds, { padding: fitPadding(map, { top: 84, bottom: 84, left: 56, right: 56 }), maxZoom: 5, duration: 700 })
    return () => {
      markers.forEach((m) => m.remove())
      choiceMarkers.current = []
    }
  }, [choices, reveal, ready])

  // Highlight the chosen answer pin.
  useEffect(() => {
    choiceMarkers.current.forEach((m) => {
      const ll = m.getLngLat()
      m.getElement().classList.toggle('selected', !!pin && pin.lat === ll.lat && pin.lng === ll.lng)
    })
  }, [pin, choices, ready])

  return (
    <div className="relative h-full w-full min-w-0 overflow-hidden">
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} data-testid="map" />

      <button
        onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        className="absolute right-2 top-10 z-10 rounded-lg bg-slate-900/85 px-2.5 py-1.5 text-xs font-semibold text-slate-200 shadow ring-1 ring-slate-700 backdrop-blur active:bg-slate-800"
        aria-label="Toggle map theme"
      >
        {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
      </button>

      <div className="absolute bottom-1 right-2 z-10 max-w-[calc(100%-1rem)] rounded bg-slate-950/60 px-1.5 py-0.5 text-[10px] leading-tight text-slate-300 backdrop-blur-sm">
        {OFFLINE ? (
          'Map: Natural Earth'
        ) : (
          <>
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="hover:underline">© OpenStreetMap</a>
            {', '}
            <a href="https://carto.com/attributions" target="_blank" rel="noreferrer" className="hover:underline">© CARTO</a>
          </>
        )}
      </div>

      {choices?.length > 0 && !reveal && !pin && (
        <div className="pointer-events-none absolute inset-x-0 bottom-8 z-10 flex justify-center px-4">
          <div className="gt-pop gt-hint rounded-full bg-slate-900/90 px-4 py-2 text-sm font-medium text-amber-300 shadow-lg ring-1 ring-amber-500/40 backdrop-blur">
            Tap a lettered pin to choose
          </div>
        </div>
      )}

      {canPlace && !pin && (
        <div className="pointer-events-none absolute inset-x-0 bottom-8 z-10 flex justify-center px-4">
          <div className="gt-pop gt-hint rounded-full bg-slate-900/90 px-4 py-2 text-sm font-medium text-amber-300 shadow-lg ring-1 ring-amber-500/40 backdrop-blur">
            Tap the map to drop your pin
          </div>
        </div>
      )}
    </div>
  )
}
