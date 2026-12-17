export interface User {
  id: number;
  name: string;
  email: string;
  role: 'USER' | 'DRIVER' | 'OWNER' | 'ADMIN' | string;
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
  latitude?: number | null;
  longitude?: number | null;
  photoUrl?: string | null;
  ownerId?: number | null;
  status?: string;
  approvalStatus?: string;
  totalBays?: number;
  evBays?: number;
  revenue?: number;
  totalRevenue?: number;
  occupancy?: number;
  ownerName?: string;
  ownerEmail?: string;
  createdAt?: string;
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
  paymentStatus?: string;
  refundStatus?: string;
  refundAmount?: number;
  payment?: PaymentInfo | null;
  upiIntent?: string;
  vpa?: string;
  demoMode?: boolean;
  paymentExpiresAt?: string;
}

export interface PaymentInfo {
  upiIntent?: string;
  amount?: number;
  vpa?: string;
  demoMode?: boolean;
  status?: string;
  expiresAt?: string;
  paymentExpiresAt?: string;
  utr?: string;
  refundStatus?: string;
  refundAmount?: number;
}

export interface BookingCreateResponse {
  booking: Booking;
  payment?: PaymentInfo | null;
}

export interface DeckApplication {
  id: number;
  name: string;
  area: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  pricePerHour: number;
  amenities?: string[];
  totalBays?: number;
  evBays?: number;
  totalSlots?: number;
  availableSlots?: number;
  photoUrl?: string | null;
  status?: string;
  approvalStatus?: string;
  ownerId?: number | null;
  ownerName?: string;
  ownerEmail?: string;
  createdAt?: string;
}

export type OwnerDeck = Lot & { bookingsCount?: number };

export interface AdminPayment {
  id?: number;
  bookingId?: number;
  bookingCode?: string;
  amount?: number;
  status?: string;
  paymentStatus?: string;
  vpa?: string;
  utr?: string;
  demoMode?: boolean;
  refundStatus?: string;
  refundAmount?: number;
  createdAt?: string;
  userName?: string;
  userEmail?: string;
  lotName?: string;
}

export interface GateScanResult {
  bookingCode: string;
  driverName?: string;
  vehicleNumber?: string;
  lotName?: string;
  slotCode?: string;
  status?: string;
  action?: string;
  overstayFee?: number;
  message?: string;
}

export interface AppNotification {
  id: number;
  title: string;
  body: string;
  type?: string;
  read: boolean;
  createdAt: string;
}

export interface AiChatResponse {
  reply: string;
  suggestedLotId?: number | null;
  source?: string;
}

export interface AiRecommendation extends Lot {
  score?: number;
  reasons?: string[];
  lot?: Lot;
}

export interface DemandForecastPoint {
  hour: number | string;
  demandScore: number;
  label?: string;
  expectedFreeBays?: number;
}

export interface DemandForecast {
  forecast: DemandForecastPoint[];
  bestHour?: number | string;
  peakHour?: number | string;
  suggestedPriceMultiplier?: number;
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
  | { name: 'admin' }
  | { name: 'list-space' }
  | { name: 'owner' }
  | { name: 'gate' };
