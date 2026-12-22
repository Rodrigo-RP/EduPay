import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { redirectGuardianToLogin } from "./guardian-session";
import { isSsoToken, endSsoSession, wasSsoSession } from "./sso-session";

async function notifyInvalidSession(res: Response, requestToken: string | null) {
  if (typeof window === "undefined") return;
  // Una respuesta de la sesión anterior no invalida la que acaba de entrar.
  if (localStorage.getItem("auth_token") !== requestToken) return;
  // Sesión iniciada desde el Dashboard que ya no sirve (venció por inactividad, tope, baja): se regresa al Dashboard.
  // También cuenta una pestaña que vivió una sesión del Dashboard y se quedó sin token (otra pestaña la cerró).
  if ((isSsoToken(requestToken) || (requestToken === null && wasSsoSession())) && (res.status === 401 || res.status === 403)) {
    const body = await res.clone().json().catch(() => null) as { code?: string; message?: string } | null;
    const sessionGone = res.status === 401 || body?.message === "Token inválido";
    if (sessionGone) { void endSsoSession(); return; }
  }
  if (localStorage.getItem("auth_type") === "guardian" && (res.status === 401 || res.status === 403)) {
    redirectGuardianToLogin();
    window.dispatchEvent(new Event("auth:invalid-session"));
    return;
  }
  const body = await res.clone().json().catch(() => null) as { code?: string; message?: string } | null;
  const invalidatedByServer = res.status === 401 && body?.code === "SESSION_INVALIDATED";
  const invalidJwt = res.status === 403 && body?.message === "Token inválido";
  if (invalidatedByServer || invalidJwt) {
    window.dispatchEvent(new Event("auth:invalid-session"));
  }
}

async function throwIfResNotOk(res: Response, requestToken: string | null) {
  if (!res.ok) {
    await notifyInvalidSession(res, requestToken);
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
}

export async function apiRequest(
  url: string,
  options?: {
    method?: string;
    body?: string;
    headers?: Record<string, string>;
  }
): Promise<Response> {
  const token = localStorage.getItem("auth_token");
  const headers: Record<string, string> = {
    ...options?.headers,
  };
  
  if (options?.body) {
    headers["Content-Type"] = "application/json";
  }
  
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method: options?.method || "GET",
    headers,
    body: options?.body,
    credentials: "include",
  });

  await throwIfResNotOk(res, token);
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    const token = localStorage.getItem("auth_token");
    const headers: Record<string, string> = {};
    
    // Query token validated
    
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const res = await fetch(queryKey[0] as string, {
      headers,
      credentials: "include",
    });

    // Query response processed
    if ((res.status === 401 || res.status === 403) && localStorage.getItem("auth_token") !== token) {
      await throwIfResNotOk(res, token);
    }

    if (localStorage.getItem("auth_type") === "guardian" && (res.status === 401 || res.status === 403)) {
      await throwIfResNotOk(res, token);
    }
    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      await notifyInvalidSession(res, token);
      return null;
    }

    if (res.status === 401) {
      await notifyInvalidSession(res, token);
      // Sesión del Dashboard: `endSsoSession` ya limpia y regresa al Dashboard; no competir con otra redirección.
      if (isSsoToken(token) || wasSsoSession()) return null;
      // Session expired or invalid — clear and redirect to login.
      // NEVER auto-reauthenticate: doing so with stored credentials is a
      // privilege-escalation risk (e.g. a guardian JWT expiring could silently
      // log the user in as an admin).
      localStorage.removeItem("auth_token");
      localStorage.removeItem("auth_user");
      localStorage.removeItem("auth_type");
      window.location.href = "/";
      return null;
    }

    if (res.status === 403) {
      // Forbidden — throw so the UI can show an appropriate error.
      throw new Error("403: No tienes permiso para realizar esta acción");
    }

    await throwIfResNotOk(res, token);
    return await res.json();
  };

export const QUERY_STALE_MS = 30_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      // Los datos se consideran frescos 30 s; pasado ese tiempo se recargan al montar la pantalla o al volver a la pestaña.
      // Antes (staleTime infinito, sin recarga al enfocar) los cambios de otras personas no se veían hasta recargar la página.
      // Las consultas que rellenan un formulario desactivan `refetchOnWindowFocus` para no pisar lo que se está editando.
      refetchOnWindowFocus: true,
      staleTime: QUERY_STALE_MS,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
