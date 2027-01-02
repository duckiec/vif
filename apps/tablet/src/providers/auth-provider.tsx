import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  fetchHostMe,
  HostApiError,
  loginHost,
  logoutHost,
  verifyHostMfa,
} from "../features/host/api";
import type {
  HostAuthUser,
  HostLoginSession,
  HostMe,
  HostMfaChallenge,
  HostVenueAccess,
} from "../features/host/types";

export const tabletSessionStorageKey = "vif.tablet.session";
export const tabletVenueStorageKey = "vif.tablet.venue";

export interface HostAuthSession {
  token: string;
  user: HostAuthUser;
  tenant: { id: string; name: string; plan: string };
  venue: HostVenueAccess;
  venues: HostVenueAccess[];
  permissions: string[];
}

export type AuthStatus = "loading" | "unauthenticated" | "authenticated";

export interface AuthContextValue {
  status: AuthStatus;
  session: HostAuthSession | null;
  challengeToken: string | null;
  signIn: (identifier: string, password: string) => Promise<{ mfaRequired: boolean }>;
  verifyMfa: (code: string) => Promise<void>;
  cancelMfa: () => void;
  signOut: () => Promise<void>;
  switchVenue: (venueId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sessionFromAccess(
  token: string,
  access: HostLoginSession | HostMe,
  preferredVenueId?: string | null,
): HostAuthSession {
  const venue =
    (preferredVenueId
      ? access.venues.find((candidate) => candidate.id === preferredVenueId)
      : undefined) ?? access.venues[0];
  if (!venue) {
    throw new HostApiError({
      status: 403,
      code: "forbidden",
      detail: "No venue is available for this account.",
    });
  }
  return {
    token,
    user: access.user,
    tenant: access.tenant,
    venue,
    venues: access.venues,
    permissions: access.permissions,
  };
}

/** Tablet device session: persists the bearer token and rehydrates the actor from `/v1/me`. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<HostAuthSession | null>(null);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [stored, preferredVenueId] = await Promise.all([
          AsyncStorage.getItem(tabletSessionStorageKey),
          AsyncStorage.getItem(tabletVenueStorageKey),
        ]);
        if (!stored) {
          if (active) {
            setStatus("unauthenticated");
          }
          return;
        }
        const me = await fetchHostMe(stored);
        if (!active) {
          return;
        }
        setSession(sessionFromAccess(stored, me, preferredVenueId));
        setStatus("authenticated");
      } catch {
        await AsyncStorage.removeItem(tabletSessionStorageKey).catch(() => {});
        if (active) {
          setSession(null);
          setStatus("unauthenticated");
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const persistSession = useCallback(async (token: string, access: HostLoginSession | HostMe) => {
    const preferredVenueId = await AsyncStorage.getItem(tabletVenueStorageKey).catch(() => null);
    const next = sessionFromAccess(token, access, preferredVenueId);
    await AsyncStorage.setItem(tabletSessionStorageKey, token).catch(() => {});
    setSession(next);
    setStatus("authenticated");
    setChallengeToken(null);
    return next;
  }, []);

  const signIn = useCallback(
    async (identifier: string, password: string): Promise<{ mfaRequired: boolean }> => {
      const result: HostLoginSession | HostMfaChallenge = await loginHost(identifier, password);
      if (result.mfaRequired) {
        setChallengeToken(result.challengeToken);
        return { mfaRequired: true };
      }
      await persistSession(result.token, result);
      return { mfaRequired: false };
    },
    [persistSession],
  );

  const verifyMfa = useCallback(
    async (code: string): Promise<void> => {
      if (!challengeToken) {
        throw new HostApiError({
          status: 401,
          code: "unauthorized",
          detail: "The verification challenge has expired.",
        });
      }
      const result = await verifyHostMfa(challengeToken, code);
      await persistSession(result.token, result);
    },
    [challengeToken, persistSession],
  );

  const cancelMfa = useCallback(() => {
    setChallengeToken(null);
  }, []);

  const signOut = useCallback(async () => {
    const token = session?.token;
    if (token) {
      void logoutHost(token);
    }
    await Promise.all([
      AsyncStorage.removeItem(tabletSessionStorageKey).catch(() => {}),
      AsyncStorage.removeItem(tabletVenueStorageKey).catch(() => {}),
    ]);
    setSession(null);
    setChallengeToken(null);
    setStatus("unauthenticated");
  }, [session?.token]);

  const switchVenue = useCallback(
    async (venueId: string): Promise<void> => {
      const current = session;
      if (!current) {
        return;
      }
      const venue = current.venues.find((candidate) => candidate.id === venueId);
      if (!venue || venue.id === current.venue.id) {
        return;
      }
      await AsyncStorage.setItem(tabletVenueStorageKey, venueId).catch(() => {});
      setSession({ ...current, venue });
    },
    [session],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      challengeToken,
      signIn,
      verifyMfa,
      cancelMfa,
      signOut,
      switchVenue,
    }),
    [status, session, challengeToken, signIn, verifyMfa, cancelMfa, signOut, switchVenue],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}
