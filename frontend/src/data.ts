import type { Lot, LotDetail, Slot, SlotStatus, SlotType } from './types';

export const AREAS = ['All', 'Koramangala', 'Indiranagar', 'MG Road', 'Whitefield', 'HSR Layout', 'Electronic City'];

/** Sample lots rendered instantly while the free-tier Java server wakes.
 *  Replaced by live API data the moment it responds. */
export const FALLBACK_LOTS: Lot[] = [
  {
    id: 1,
    name: 'Pulse Deck Koramangala',
    area: 'Koramangala',
    address: '80 Feet Road, near Sony Signal, Koramangala',
    pricePerHour: 50,
    totalSlots: 36,
    availableSlots: 14,
    rating: 4.7,
    amenities: ['EV Charging', 'CCTV', 'Covered', '24×7'],
    openHours: '24×7',
  },
  {
    id: 2,
    name: '100 Feet Road Parking Loft',
    area: 'Indiranagar',
    address: '100 Feet Road, Indiranagar',
    pricePerHour: 60,
    totalSlots: 30,
    availableSlots: 8,
    rating: 4.5,
    amenities: ['Covered', 'Valet', 'CCTV'],
    openHours: '6 AM – 12 AM',
  },
  {
    id: 3,
    name: 'MG Road Metro Bay',
    area: 'MG Road',
    address: 'MG Road, near Trinity Metro Station',
    pricePerHour: 80,
    totalSlots: 42,
    availableSlots: 19,
    rating: 4.8,
    amenities: ['EV Charging', 'Covered', 'CCTV', '24×7'],
    openHours: '24×7',
  },
  {
    id: 4,
    name: 'ITPL Tech Parkade',
    area: 'Whitefield',
    address: 'ITPL Main Road, Whitefield',
    pricePerHour: 40,
    totalSlots: 48,
    availableSlots: 27,
    rating: 4.6,
    amenities: ['EV Charging', 'Covered', 'Security'],
    openHours: '5 AM – 11 PM',
  },
  {
    id: 5,
    name: 'HSR Sector 1 Parking Plaza',
    area: 'HSR Layout',
    address: '27th Main, Sector 1, HSR Layout',
    pricePerHour: 45,
    totalSlots: 32,
    availableSlots: 11,
    rating: 4.4,
    amenities: ['CCTV', 'Bike Zone', 'Covered'],
    openHours: '6 AM – 11 PM',
  },
  {
    id: 6,
    name: 'E-City Phase 1 Parkade',
    area: 'Electronic City',
    address: 'Hosur Road, Electronic City Phase 1',
    pricePerHour: 35,
    totalSlots: 54,
    availableSlots: 33,
    rating: 4.5,
    amenities: ['EV Charging', '24×7', 'Security', 'CCTV'],
    openHours: '24×7',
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
