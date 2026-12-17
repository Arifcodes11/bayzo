import type { Lot } from './types';

/** Photorealistic Bayzo imagery (generated separately into
 *  public/images/). Every consumer renders the SVG AreaArt beneath and
 *  hides the <img> on error, so a missing file never breaks the layout. */
export const HERO_IMAGE = '/images/hero-bengaluru.jpg';

const AREA_SLUGS: Record<string, string> = {
  'mg road': 'mg-road',
  koramangala: 'koramangala',
  indiranagar: 'indiranagar',
  whitefield: 'whitefield',
  'hsr layout': 'hsr-layout',
  hsr: 'hsr-layout',
  'electronic city': 'electronic-city',
};

export function areaSlug(area?: string, name?: string): string | null {
  const hay = `${area || ''} ${name || ''}`.toLowerCase();
  // Longest key first so "electronic city" wins over shorter fragments.
  for (const key of Object.keys(AREA_SLUGS).sort((a, b) => b.length - a.length)) {
    if (hay.includes(key)) return AREA_SLUGS[key];
  }
  return null;
}

export function areaImage(area?: string, name?: string): string {
  const slug = areaSlug(area, name);
  return slug ? `/images/area-${slug}.jpg` : HERO_IMAGE;
}

export function deckImage(lot: Pick<Lot, 'area' | 'name' | 'photoUrl'>): string {
  if (lot.photoUrl) return lot.photoUrl;
  const slug = areaSlug(lot.area, lot.name);
  return slug ? `/images/deck-${slug}.jpg` : HERO_IMAGE;
}
