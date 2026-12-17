import type {
  AdminPayment, AdminStats, AiChatResponse, AiRecommendation, AppNotification, AuthResponse,
  Booking, BookingCreateResponse, DeckApplication, DemandForecast, GateScanResult, Hold, Lot,
  LotDetail, OwnerDeck, PaymentInfo, User,
} from './types';

export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8080';

const TOKEN_KEY = 'parkpulse_token';
const USER_KEY = 'parkpulse_user';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function storeAuth(token: string, user: User): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError('The Java server is still waking up. Give it a few seconds and try again.', 0);
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string; error?: string };
      message = body.message || body.error || message;
    } catch {
      /* keep default */
    }
    throw new ApiError(message, res.status);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try { return JSON.parse(text) as T; } catch { return undefined as T; }
}

export async function pingHealth(timeoutMs = 8000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_URL}/api/health`, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  signup: (name: string, email: string, password: string, phone?: string, role: 'DRIVER' | 'OWNER' = 'DRIVER') =>
    request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, role, ...(phone ? { phone } : {}) }),
    }),
  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  me: () => request<User>('/api/auth/me'),
  lots: (search = '', area = '') => {
    const q = new URLSearchParams();
    if (search) q.set('search', search);
    if (area) q.set('area', area);
    const qs = q.toString();
    return request<Lot[]>(`/api/lots${qs ? `?${qs}` : ''}`);
  },
  lot: (id: number) => request<LotDetail>(`/api/lots/${id}`),
  hold: (slotId: number) =>
    request<Hold>('/api/bookings/hold', { method: 'POST', body: JSON.stringify({ slotId }) }),
  createBooking: async (
    slotId: number, vehicleNumber: string, startTime: string, endTime: string,
  ): Promise<BookingCreateResponse> => {
    // Contract: { booking, payment }. Tolerate a flat booking (older
    // backend) or a booking with an embedded payment field.
    const raw = await request<BookingCreateResponse & Booking>('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({ slotId, vehicleNumber, startTime, endTime }),
    });
    if (raw && typeof raw === 'object' && 'booking' in raw && raw.booking) {
      return { booking: raw.booking, payment: raw.payment ?? raw.booking.payment ?? null };
    }
    const booking = raw as Booking;
    return { booking, payment: booking.payment ?? null };
  },
  confirmPayment: async (bookingId: number, utr: string): Promise<Booking> => {
    const raw = await request<Booking & { booking?: Booking }>(`/api/payments/${bookingId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ utr }),
    });
    return raw?.booking ?? raw;
  },
  /** Best-effort refetch of a payment intent for a pending booking. */
  paymentFor: async (bookingId: number): Promise<PaymentInfo | null> => {
    try {
      const raw = await request<PaymentInfo & { payment?: PaymentInfo }>(`/api/payments/${bookingId}`);
      return raw?.payment ?? raw ?? null;
    } catch {
      return null;
    }
  },
  myBookings: () => request<Booking[]>('/api/bookings/my'),
  cancelBooking: (id: number) => request<Booking>(`/api/bookings/${id}/cancel`, { method: 'POST' }),
  extendBooking: (id: number, extraHours: number) =>
    request<Booking>(`/api/bookings/${id}/extend`, { method: 'POST', body: JSON.stringify({ extraHours }) }),
  adminStats: () => request<AdminStats>('/api/admin/stats'),
  adminBookings: () => request<Booking[]>('/api/admin/bookings'),
  checkin: (id: number) => request<Booking>(`/api/admin/bookings/${id}/checkin`, { method: 'POST' }),
  checkout: (id: number) => request<Booking>(`/api/admin/bookings/${id}/checkout`, { method: 'POST' }),
  createLot: (payload: { name: string; area: string; address: string; pricePerHour: number; amenities: string[] }) =>
    request<Lot>('/api/admin/lots', { method: 'POST', body: JSON.stringify(payload) }),
  createSlot: (lotId: number, payload: { code: string; floor: string; type: string }) =>
    request<unknown>(`/api/admin/lots/${lotId}/slots`, { method: 'POST', body: JSON.stringify(payload) }),

  /* ---- Phase 1: owner onboarding ---- */
  createOwnerDeck: (payload: {
    name: string; area: string; address: string; latitude: number; longitude: number;
    pricePerHour: number; amenities: string[]; totalBays: number; evBays: number; photoUrl?: string;
  }) => request<OwnerDeck>('/api/owner/decks', { method: 'POST', body: JSON.stringify(payload) }),
  ownerDecks: () => request<OwnerDeck[]>('/api/owner/decks'),
  ownerBookings: () => request<Booking[]>('/api/owner/bookings'),

  /* ---- Phase 1: admin approvals + payments ---- */
  deckApplications: () => request<DeckApplication[]>('/api/admin/deck-applications'),
  approveDeck: (id: number) =>
    request<DeckApplication>(`/api/admin/deck-applications/${id}/approve`, { method: 'POST' }),
  rejectDeck: (id: number) =>
    request<DeckApplication>(`/api/admin/deck-applications/${id}/reject`, { method: 'POST' }),
  adminPayments: () => request<AdminPayment[]>('/api/admin/payments'),

  /* ---- Phase 1: gate scanner ---- */
  gateScan: (qrPayload: string) =>
    request<GateScanResult>('/api/gate/scan', { method: 'POST', body: JSON.stringify({ qrPayload }) }),

  /* ---- Phase 1: notifications ---- */
  notifications: () => request<AppNotification[]>('/api/notifications/my'),
  markNotificationRead: (id: number) =>
    request<unknown>(`/api/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    request<unknown>('/api/notifications/read-all', { method: 'POST' }),

  /* ---- Phase 1: AI ---- */
  aiChat: (message: string) =>
    request<AiChatResponse>('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message }) }),
  aiRecommendations: (area = '', maxPrice?: number) => {
    const q = new URLSearchParams();
    if (area && area !== 'All') q.set('area', area);
    if (maxPrice) q.set('maxPrice', String(maxPrice));
    const qs = q.toString();
    return request<AiRecommendation[]>(`/api/ai/recommendations${qs ? `?${qs}` : ''}`);
  },
  aiDemand: (lotId: number) => request<DemandForecast>(`/api/ai/demand/${lotId}`),
};
