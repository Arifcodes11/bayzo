import { createContext, useContext } from 'react';
import type { User, View } from './types';

export interface AppContextValue {
  user: User | null;
  serverOnline: boolean;
  navigate: (view: View) => void;
  toast: (message: string, kind?: 'success' | 'error' | 'info') => void;
  onAuth: (token: string, user: User) => void;
  logout: () => void;
}

export const AppContext = createContext<AppContextValue>({
  user: null,
  serverOnline: false,
  navigate: () => undefined,
  toast: () => undefined,
  onAuth: () => undefined,
  logout: () => undefined,
});

export const useApp = () => useContext(AppContext);
