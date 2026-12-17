import { useEffect, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import { lotCoords } from '../data';
import type { Lot } from '../types';
import { formatINR } from '../utils';

/**
 * Real street map (OpenStreetMap / CartoDB), lazily loaded so Leaflet
 * stays out of the initial bundle. Only divIcons are used, which avoids
 * Leaflet's broken default marker-image paths under bundlers entirely.
 * Any failure renders a branded fallback — never a blank page.
 */

type L = typeof Leaflet;

const LIGHT_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const LIGHT_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const DARK_TILES = LIGHT_TILES; // CARTO basemaps now require an API key; OSM tiles + CSS dark filter instead (free, no key)
const DARK_ATTR = LIGHT_ATTR;

function currentTheme(): 'light' | 'dark' {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function pinIcon(Lib: L, free: number) {
  return Lib.divIcon({
    className: 'bayzo-pin-wrap',
    html: `<span class="bayzo-pin${free === 0 ? ' is-full' : ''}"><b>${free}</b><small>free</small></span>`,
    iconSize: [52, 52],
    iconAnchor: [26, 48],
    popupAnchor: [0, -46],
  });
}

export default function RealMap({
  lots,
  onSelectLot,
  single = false,
  className = '',
  ariaLabel = 'Live street map of Bayzo parking decks in Bengaluru',
}: {
  lots: Lot[];
  onSelectLot?: (lotId: number) => void;
  single?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const libRef = useRef<L | null>(null);
  const tilesRef = useRef<Leaflet.TileLayer | null>(null);
  const markersRef = useRef<Leaflet.LayerGroup | null>(null);
  const lotsRef = useRef(lots);
  lotsRef.current = lots;
  const selectRef = useRef(onSelectLot);
  selectRef.current = onSelectLot;
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  const points = lots
    .map((lot) => ({ lot, coords: lotCoords(lot) }))
    .filter((p): p is { lot: Lot; coords: { latitude: number; longitude: number } } => p.coords !== null);
  const pointsKey = points
    .map((p) => `${p.lot.id}:${p.coords.latitude},${p.coords.longitude}:${p.lot.availableSlots}:${p.lot.pricePerHour}:${p.lot.name}`)
    .join('|');

  const hasPoints = points.length > 0;

  // Boot Leaflet once points exist (dynamic import = lazy chunk + CSS).
  useEffect(() => {
    if (!hasPoints) return;
    let cancelled = false;
    let resizeObserver: ResizeObserver | undefined;
    let themeObserver: MutationObserver | undefined;
    const onVisibility = () => {
      if (!document.hidden) mapRef.current?.invalidateSize();
    };

    (async () => {
      try {
        const [mod] = await Promise.all([
          import('leaflet'),
          import('leaflet/dist/leaflet.css'),
        ]);
        if (cancelled || !hostRef.current) return;
        const Lib = ((mod as { default?: L }).default ?? mod) as L;
        libRef.current = Lib;

        const map = Lib.map(hostRef.current, {
          scrollWheelZoom: false,
          attributionControl: true,
        });
        mapRef.current = map;
        // Bengaluru default until markers fit the view.
        map.setView([12.95, 77.64], 11);

        const applyTiles = () => {
          const dark = currentTheme() === 'dark';
          if (tilesRef.current) tilesRef.current.remove();
          tilesRef.current = Lib.tileLayer(dark ? DARK_TILES : LIGHT_TILES, {
            className: dark ? 'bayzo-tiles-dark' : '',
            attribution: dark ? DARK_ATTR : LIGHT_ATTR,
            maxZoom: 19,
            subdomains: 'abcd',
          }).addTo(map);
          window.setTimeout(() => map.invalidateSize(), 60);
        };
        applyTiles();

        markersRef.current = Lib.layerGroup().addTo(map);
        setReady(true);

        themeObserver = new MutationObserver(applyTiles);
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-theme'],
        });
        if (typeof ResizeObserver !== 'undefined' && hostRef.current) {
          resizeObserver = new ResizeObserver(() => map.invalidateSize());
          resizeObserver.observe(hostRef.current);
        }
        document.addEventListener('visibilitychange', onVisibility);
        window.setTimeout(() => map.invalidateSize(), 120);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      themeObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      mapRef.current?.remove();
      mapRef.current = null;
      markersRef.current = null;
      tilesRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPoints]);

  // (Re)draw markers whenever the lot data changes.
  useEffect(() => {
    const Lib = libRef.current;
    const map = mapRef.current;
    const group = markersRef.current;
    if (!ready || !Lib || !map || !group) return;
    group.clearLayers();

    const current = lotsRef.current
      .map((lot) => ({ lot, coords: lotCoords(lot) }))
      .filter((p): p is { lot: Lot; coords: { latitude: number; longitude: number } } => p.coords !== null);

    current.forEach(({ lot, coords }) => {
      const marker = Lib.marker([coords.latitude, coords.longitude], {
        icon: pinIcon(Lib, lot.availableSlots),
        title: lot.name,
        keyboard: true,
      });

      const popup = document.createElement('div');
      popup.className = 'bayzo-popup';
      const title = document.createElement('strong');
      title.textContent = lot.name;
      const meta = document.createElement('span');
      meta.textContent = `${lot.area} · ${formatINR(lot.pricePerHour)}/hr · ${lot.availableSlots} of ${lot.totalSlots} bays free`;
      popup.append(title, meta);
      if (!single) {
        const book = document.createElement('button');
        book.type = 'button';
        book.className = 'bayzo-popup-book';
        book.textContent = 'Book a bay →';
        book.addEventListener('click', () => selectRef.current?.(lot.id));
        popup.append(book);
      } else {
        const dir = document.createElement('a');
        dir.className = 'bayzo-popup-book';
        dir.href = `https://www.google.com/maps/dir/?api=1&destination=${coords.latitude},${coords.longitude}`;
        dir.target = '_blank';
        dir.rel = 'noreferrer';
        dir.textContent = 'Get directions →';
        popup.append(dir);
      }
      marker.bindPopup(popup);
      marker.addTo(group);
    });

    if (current.length === 1) {
      map.setView([current[0].coords.latitude, current[0].coords.longitude], 15);
    } else if (current.length > 1) {
      const bounds = Lib.latLngBounds(
        current.map((p) => [p.coords.latitude, p.coords.longitude] as [number, number]),
      );
      // Tight fit: wide city-wide bounds (Electronic City → Whitefield)
      // make fitBounds zoom too far out, so centre on the bounds at
      // zoom 12 — every deck pin still lands inside the frame.
      const span = bounds.getNorthEast().lat - bounds.getSouthWest().lat;
      const spanLng = bounds.getNorthEast().lng - bounds.getSouthWest().lng;
      if (span > 0.1 || spanLng > 0.1) {
        map.setView(bounds.getCenter(), 12);
      } else {
        map.fitBounds(bounds.pad(0.01), { padding: [5, 5], maxZoom: 12 });
      }
    }
    window.setTimeout(() => map.invalidateSize(), 60);
    // pointsKey captures every field the markers/popup render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pointsKey, single]);

  if (failed || points.length === 0) {
    return (
      <div className={`real-map-fallback ${className}`} role="status">
        <p><b>Street map unavailable right now.</b></p>
        <p>Decks are still bookable below — or open directions:</p>
        <ul>
          {points.slice(0, 6).map(({ lot, coords }) => (
            <li key={lot.id}>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${coords.latitude},${coords.longitude}`}
                target="_blank"
                rel="noreferrer"
              >
                {lot.name} — {lot.availableSlots} free
              </a>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className={`real-map-shell ${className}`}>
      <div ref={hostRef} className="real-map" role="application" aria-label={ariaLabel} />
      {!ready && (
        <div className="real-map-loading" role="status">
          <span className="spinner spinner-dark" aria-hidden="true" /> Loading live street map…
        </div>
      )}
    </div>
  );
}
