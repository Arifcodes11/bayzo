import type { Lot, LotDetail, Slot, SlotStatus, SlotType } from './types';

export const AREAS = ['All', 'Koramangala', 'Indiranagar', 'MG Road', 'Whitefield', 'HSR Layout', 'Electronic City'];

export const AREA_COORDS: Record<string, { latitude: number; longitude: number }> = {
  'MG Road': { latitude: 12.9758, longitude: 77.6063 },
  Koramangala: { latitude: 12.9352, longitude: 77.6245 },
  Indiranagar: { latitude: 12.9784, longitude: 77.6408 },
  Whitefield: { latitude: 12.9698, longitude: 77.75 },
  'HSR Layout': { latitude: 12.9116, longitude: 77.6412 },
  'Electronic City': { latitude: 12.8452, longitude: 77.6602 },
};

/** Real coordinates for a lot: API values first, then the known area centre. */
export function lotCoords(lot: { latitude?: number | null; longitude?: number | null; area?: string; name?: string }): { latitude: number; longitude: number } | null {
  if (typeof lot.latitude === 'number' && typeof lot.longitude === 'number'
    && Number.isFinite(lot.latitude) && Number.isFinite(lot.longitude)) {
    return { latitude: lot.latitude, longitude: lot.longitude };
  }
  const key = Object.keys(AREA_COORDS).find(
    (a) => a.toLowerCase() === (lot.area || '').toLowerCase()
      || (lot.name || '').toLowerCase().includes(a.toLowerCase()),
  );
  return key ? AREA_COORDS[key] : null;
}

/** Sample lots rendered instantly while the free-tier Java server wakes.
 *  Replaced by live API data the moment it responds. */
export const FALLBACK_LOTS: Lot[] = [
  {
    id: 1,
    name: 'Koramangala Forum Hub',
    area: 'Koramangala',
    address: '80 Feet Road, near Sony Signal, Koramangala',
    pricePerHour: 50,
    totalSlots: 36,
    availableSlots: 14,
    rating: 4.7,
    amenities: ['EV Charging', 'CCTV', 'Covered', '24×7'],
    openHours: '24×7',
    latitude: 12.9352,
    longitude: 77.6245,
  },
  {
    id: 2,
    name: 'Indiranagar 100ft Road Park',
    area: 'Indiranagar',
    address: '100 Feet Road, Indiranagar',
    pricePerHour: 60,
    totalSlots: 30,
    availableSlots: 8,
    rating: 4.5,
    amenities: ['Covered', 'Valet', 'CCTV'],
    openHours: '6 AM – 12 AM',
    latitude: 12.9784,
    longitude: 77.6408,
  },
  {
    id: 3,
    name: 'MG Road Metro Park',
    area: 'MG Road',
    address: 'MG Road, near Trinity Metro Station',
    pricePerHour: 80,
    totalSlots: 42,
    availableSlots: 19,
    rating: 4.8,
    amenities: ['EV Charging', 'Covered', 'CCTV', '24×7'],
    openHours: '24×7',
    latitude: 12.9758,
    longitude: 77.6063,
  },
  {
    id: 4,
    name: 'Whitefield ITPL Gate Park',
    area: 'Whitefield',
    address: 'ITPL Main Road, Whitefield',
    pricePerHour: 40,
    totalSlots: 48,
    availableSlots: 27,
    rating: 4.6,
    amenities: ['EV Charging', 'Covered', 'Security'],
    openHours: '5 AM – 11 PM',
    latitude: 12.9698,
    longitude: 77.75,
  },
  {
    id: 5,
    name: 'HSR Layout Sector 1 Park',
    area: 'HSR Layout',
    address: '27th Main, Sector 1, HSR Layout',
    pricePerHour: 45,
    totalSlots: 32,
    availableSlots: 11,
    rating: 4.4,
    amenities: ['CCTV', 'Bike Zone', 'Covered'],
    openHours: '6 AM – 11 PM',
    latitude: 12.9116,
    longitude: 77.6412,
  },
  {
    id: 6,
    name: 'Electronic City Phase 1 Park',
    area: 'Electronic City',
    address: 'Hosur Road, Electronic City Phase 1',
    pricePerHour: 35,
    totalSlots: 54,
    availableSlots: 33,
    rating: 4.5,
    amenities: ['EV Charging', '24×7', 'Security', 'CCTV'],
    openHours: '24×7',
    latitude: 12.8452,
    longitude: 77.6602,
  },
];

const STATUS_PATTERN: SlotStatus[] = [
  'AVAILABLE', 'OCCUPIED', 'AVAILABLE', 'BOOKED', 'AVAILABLE', 'AVAILABLE',
  'OCCUPIED', 'HELD', 'AVAILABLE', 'AVAILABLE', 'MAINTENANCE', 'AVAILABLE',
];

export function fallbackLotDetail(lot: Lot): LotDetail {
  const floors = ['B1', 'G', '1'];
  const slots: Slot[] = [];
  floors.forEach((floor, fi) => {
    for (let i = 0; i < 12; i += 1) {
      const type: SlotType = i % 7 === 3 ? 'EV' : i % 5 === 4 ? 'BIKE' : 'CAR';
      slots.push({
        id: lot.id * 1000 + fi * 100 + i + 1,
        code: `${floor}-${String(i + 1).padStart(2, '0')}`,
        floor,
        type,
        status: STATUS_PATTERN[(i + fi * 3 + lot.id) % STATUS_PATTERN.length],
      });
    }
  });
  return { ...lot, slots };
}
