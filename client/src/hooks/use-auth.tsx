import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { apiRequest } from "@/lib/queryClient";
import { redirectGuardianToLogin } from "@/lib/guardian-session";
import { isSsoSession, wasSsoSession, endSsoSession, startSsoSessionKeeper, clearSsoActivity } from "@/lib/sso-session";
import { storedDashboardUrl, fetchDashboardUrl } from "@/lib/dashboard-link";

interface User {
  id: number;
  email: string;
  name: string;
  role: string;
  campus_id: number;
  requires_password_change?: boolean;
  requires_twofa_setup?: boolean;
  telefono?: string;
  foto_url?: string;
}

interface Guardian {
  id: number;
  email: string | null;
  nombre_completo: string;
  telefono?: string;
  foto_url?: string;
}

interface AuthContextType {
  user: User | null;
  guardian: Guardian | null;
  isLoading: boolean;
  login: (email: string, password: string, totp_code?: string) => Promise<void>;
  guardianLogin: (email: string, password: string) => Promise<void>;
  /**
   * Cierra la sesión y regresa al Dashboard (si se conoce su URL). `{ redirectToDashboard: false }` solo para flujos internos que
   * reinician sesión. Acepta `unknown` porque también se usa directamente como manejador de clic (recibe el evento).
   */
  logout: (options?: unknown) => void;
  completeTwofa: (token: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [guardian, setGuardian] = useState<Guardian | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const completeTwofa = (token: string) => {
    if (!user) return;
    const updated = { ...user, requires_twofa_setup: false };
    localStorage.setItem("auth_token", token);
    localStorage.setItem("auth_user", JSON.stringify(updated));
    setUser(updated);
  };

  useEffect(() => {
    const clearInvalidSession = () => {
      // Una sesión iniciada desde el Dashboard que termina (inactividad, tope, baja) regresa al Dashboard.
      // No se vacía el estado antes de salir: con `user` en null la pantalla mostraría un instante el inicio de sesión de EduPay.
      if (isSsoSession() || wasSsoSession()) {
        void endSsoSession();
        return;
      }
      if (localStorage.getItem("auth_type") === "guardian") redirectGuardianToLogin();
      localStorage.removeItem("auth_token");
      localStorage.removeItem("auth_type");
      localStorage.removeItem("auth_user");
      setUser(null);
      setGuardian(null);
    };

    window.addEventListener("auth:invalid-session", clearInvalidSession);
    // Vigila la inactividad (1 h) y renueva el token mientras haya uso; no hace nada si no es una sesión SSO.
    const stopSsoKeeper = startSsoSessionKeeper();

    // Check for existing token on mount
    const token = localStorage.getItem("auth_token");
    const userType = localStorage.getItem("auth_type");
    
    if (token && userType === "user") {
      // No renderizar pantallas de personal a partir de un indicador viejo o
      // manipulado en localStorage: la sesión y el paso pendiente los decide el servidor.
      fetch("/api/auth/user", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
        .then(async response => {
          if (!response.ok) throw new Error("Sesión inválida");
          const loaded: User = await response.json();
          localStorage.setItem("auth_user", JSON.stringify(loaded));
          setUser(loaded);
        })
        .catch(clearInvalidSession)
        .finally(() => setIsLoading(false));
    } else if (token && userType) {
      setIsLoading(false);
      const userData = localStorage.getItem("auth_user");
      if (userData) {
        const parsedUser = JSON.parse(userData);
        setGuardian(parsedUser);
      }
    } else {
      setIsLoading(false);
    }

    return () => {
      window.removeEventListener("auth:invalid-session", clearInvalidSession);
      stopSsoKeeper();
    };
  }, []);

  const login = async (email: string, password: string, totp_code?: string) => {
    try {
      const body: Record<string, string> = { email, password };
      if (totp_code) body.totp_code = totp_code;

      const response = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(body),
      });

      const data = await response.json();

      // Server returns { requires_totp: true } when 2FA is configured but no code sent yet
      if (data.requires_totp) {
        const err = new Error("REQUIRES_TOTP");
        (err as any).requires_totp = true;
        throw err;
      }

      localStorage.setItem("auth_token", data.token);
      localStorage.setItem("auth_type", "user");
      localStorage.setItem("auth_user", JSON.stringify(data.user));

      setUser(data.user);
      setGuardian(null);
    } catch (error) {
      throw error;
    }
  };

  const guardianLogin = async (email: string, password: string) => {
    try {
      const response = await apiRequest("/api/auth/guardian-login", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
        })
      });
      
      const data = await response.json();
      
      localStorage.setItem("auth_token", data.token);
      localStorage.setItem("auth_type", "guardian");
      localStorage.setItem("auth_user", JSON.stringify(data.guardian));
      
      setGuardian(data.guardian);
      setUser(null);
    } catch (error) {
      throw error;
    }
  };

  // `logout` también se usa como manejador de clic (recibe el evento): solo `redirectToDashboard === false` evita la redirección.
  const logout = (options?: unknown) => {
    const redirect = (options as { redirectToDashboard?: unknown } | null | undefined)?.redirectToDashboard !== false;
    const dashboardUrl = redirect ? storedDashboardUrl() : null;
    clearSsoActivity();
    localStorage.removeItem("auth_token");
    localStorage.removeItem("auth_type");
    localStorage.removeItem("auth_user");
    // Cerrar sesión siempre regresa al Dashboard, sin pasar por la pantalla de inicio de sesión de EduPay.
    if (dashboardUrl) { window.location.assign(dashboardUrl); return; }
    setUser(null);
    setGuardian(null);
    // Sin URL guardada (la sesión no entró por el Dashboard): se consulta la configuración y, si hay Dashboard, se va allá.
    if (redirect) void fetchDashboardUrl().then((url) => { if (url) window.location.assign(url); }).catch(() => {});
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        guardian,
        isLoading,
        login,
        guardianLogin,
        logout,
        completeTwofa,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
