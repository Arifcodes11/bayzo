export interface User {
  id: number;
  name: string;
  email: string;
  role: 'USER' | 'ADMIN' | string;
  phone?: string | null;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Lot {
  id: number;
  name: string;
  area: string;
  address: string;
  pricePerHour: number;
  totalSlots: number;
  availableSlots: number;
  rating: number;
  amenities: string[];
  openHours: string;
}

export type SlotStatus = 'AVAILABLE' | 'HELD' | 'BOOKED' | 'OCCUPIED' | 'MAINTENANCE';
export type SlotType = 'CAR' | 'BIKE' | 'EV';

export interface Slot {
  id: number;
  code: string;
  floor: string;
  type: SlotType;
  status: SlotStatus;
}

export interface LotDetail extends Lot {
  slots: Slot[];
}

export interface Hold {
  holdId: number | string;
  slotId: number;
  expiresAt: string;
}

export interface Booking {
  id: number;
  bookingCode: string;
  lotId: number;
  lotName: string;
  slotId: number;
  slotCode: string;
  vehicleNumber: string;
  startTime: string;
  endTime: string;
  amount: number;
  status: string;
  qrPayload: string;
  createdAt: string;
  userName?: string;
  userEmail?: string;
}

export interface AdminStats {
  totalLots: number;
  totalSlots: number;
  availableSlots: number;
  totalBookings: number;
  activeBookings: number;
  todayRevenue: number;
  totalRevenue: number;
  totalUsers: number;
}

export type View =
  | { name: 'home' }
  | { name: 'lot'; id: number }
  | { name: 'auth' }
  | { name: 'bookings' }
  | { name: 'admin' };
