import type { AdminStats, AuthResponse, Booking, Hold, Lot, LotDetail, User } from './types';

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
  return (await res.json()) as T;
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
  signup: (name: string, email: string, password: string, phone?: string) =>
    request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, ...(phone ? { phone } : {}) }),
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
  createBooking: (slotId: number, vehicleNumber: string, startTime: string, endTime: string) =>
    request<Booking>('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({ slotId, vehicleNumber, startTime, endTime }),
    }),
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
};
