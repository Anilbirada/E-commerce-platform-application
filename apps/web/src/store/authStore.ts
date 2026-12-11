import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface AuthUser {
  id: number;
  full_name: string;
  email?: string | null;
  mobile?: string | null;
  is_staff: boolean;
  roles: string[];
  permissions: string[];
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  guestToken: string | null;
  deliveryPin: string;
  setSession: (accessToken: string, refreshToken: string, user: AuthUser) => void;
  clearSession: () => void;
  setGuestToken: (token: string) => void;
  setDeliveryPin: (pin: string) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      guestToken: null,
      deliveryPin: "",
      setSession: (accessToken, refreshToken, user) =>
        set({ accessToken, refreshToken, user }),
      clearSession: () =>
        set({ accessToken: null, refreshToken: null, user: null }),
      setGuestToken: (guestToken) => set({ guestToken }),
      setDeliveryPin: (deliveryPin) => set({ deliveryPin }),
    }),
    {
      name: "rsr-auth-store",
    }
  )
);
