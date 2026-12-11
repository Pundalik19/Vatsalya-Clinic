import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { apiGet, apiPost, ApiError, getAccessToken, getActiveTenantId, isBackendConfigured, saveAccessToken, saveActiveTenantId, type ApiProfile } from '@/lib/api';

export type UserRole = 'patient' | 'doctor' | 'admin';

export type UserProfile = ApiProfile & { role: UserRole };

export type AuthSession = {
  access_token: string;
  user: { id: string; phone: string };
};

export type TenantMembership = {
  id: string;
  slug: string;
  name: string;
  role: 'owner' | 'admin' | 'doctor' | 'receptionist' | 'custom';
};

type AuthContextValue = {
  session: AuthSession | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  memberships: TenantMembership[];
  activeTenant: TenantMembership | null;
  signIn: (token: string, profile: UserProfile) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshMemberships: () => Promise<void>;
  selectTenant: (tenantId: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(isBackendConfigured);
  const [error, setError] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<string | null>(null);

  const refreshMemberships = useCallback(async () => {
    const { memberships: available } = await apiGet<{ memberships: TenantMembership[] }>('tenant-memberships');
    setMemberships(available);
    const savedTenantId = await getActiveTenantId();
    const selected = available.some((tenant) => tenant.id === savedTenantId)
      ? savedTenantId
      : available.length === 1 ? available[0].id : null;
    await saveActiveTenantId(selected);
    setActiveTenantId(selected);
  }, []);

  const signIn = useCallback(async (token: string, nextProfile: UserProfile) => {
    await saveAccessToken(token);
    await saveActiveTenantId(null);
    setMemberships([]);
    setActiveTenantId(null);
    setProfile(nextProfile);
    setSession({ access_token: token, user: { id: nextProfile.user_id, phone: nextProfile.phone } });
    setError(null);
    try {
      await refreshMemberships();
    } catch (membershipError) {
      setError(membershipError instanceof Error ? membershipError.message : 'Could not load clinic access.');
    }
  }, [refreshMemberships]);

  const signOut = useCallback(async () => {
    let signOutError: Error | null = null;
    try {
      await apiPost<{ ok: boolean }>('logout');
    } catch (requestError) {
      signOutError = requestError instanceof Error ? requestError : new Error('Could not sign out.');
    } finally {
      await saveAccessToken(null);
      await saveActiveTenantId(null);
      setSession(null);
      setProfile(null);
      setMemberships([]);
      setActiveTenantId(null);
    }
    if (signOutError) throw signOutError;
  }, []);

  const selectTenant = useCallback(async (tenantId: string) => {
    if (!memberships.some((membership) => membership.id === tenantId)) {
      throw new Error('You do not belong to the selected clinic.');
    }
    await saveActiveTenantId(tenantId);
    setActiveTenantId(tenantId);
  }, [memberships]);

  const refreshProfile = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const { profile: nextProfile } = await apiGet<{ profile: UserProfile }>('me');
      setProfile(nextProfile);
      await refreshMemberships();
      setError(null);
    } catch (profileError) {
      if (profileError instanceof ApiError && profileError.status === 401) {
        await saveAccessToken(null);
        setSession(null);
        setProfile(null);
      }
      setError(profileError instanceof Error ? profileError.message : 'Could not load your account profile.');
    } finally {
      setLoading(false);
    }
  }, [refreshMemberships, session]);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;
        const { profile: storedProfile } = await apiGet<{ profile: UserProfile }>('me');
        if (!active) return;
        setProfile(storedProfile);
        setSession({ access_token: token, user: { id: storedProfile.user_id, phone: storedProfile.phone } });
        const { memberships: available } = await apiGet<{ memberships: TenantMembership[] }>('tenant-memberships');
        if (!active) return;
        setMemberships(available);
        const storedTenantId = await getActiveTenantId();
        const selected = available.some((tenant) => tenant.id === storedTenantId)
          ? storedTenantId
          : available.length === 1 ? available[0].id : null;
        await saveActiveTenantId(selected);
        if (!active) return;
        setActiveTenantId(selected);
      } catch (sessionError) {
        if (active) {
          if (sessionError instanceof ApiError && sessionError.status === 401) {
            await saveAccessToken(null);
          }
          if (sessionError instanceof Error && !(sessionError instanceof ApiError && sessionError.status === 401)) {
            setError(sessionError.message);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    if (isBackendConfigured) void initialize();

    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(
    () => ({
      session,
      profile,
      loading,
      error,
      memberships,
      activeTenant: memberships.find((membership) => membership.id === activeTenantId) ?? null,
      signIn,
      signOut,
      refreshProfile,
      refreshMemberships,
      selectTenant,
    }),
    [session, profile, loading, error, memberships, activeTenantId, signIn, signOut, refreshProfile, refreshMemberships, selectTenant],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider.');
  return context;
}
