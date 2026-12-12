import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";
import type { StaffProfile, StaffRole } from "../../lib/roles";

type OfflineUser = { id: string; email: string };
type OfflineSession = {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  expires_at: number;
  refresh_token: string;
  user: OfflineUser;
};

interface DemoAccount extends StaffProfile {
  passwordHash: string;
}

interface AuthState {
  session: OfflineSession | null;
  profile: StaffProfile | null;
  loading: boolean;
  profileLoading: boolean;
  configured: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const STORAGE_KEY = "hms.offline.accounts.v1";
const SESSION_KEY = "hms.offline.session.v1";
const INITIAL_PASSWORD_HASH =
  "c775e7b757ede630cd0aa1113bd102661ab38829ca52a6422ab782862f268646";

const seedAccounts: DemoAccount[] = [
  { userId: "offline-admin", email: "admin@gmail.com", displayName: "Alex Morgan", role: "admin", wardId: null, isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
  { userId: "offline-info", email: "information_officer@gmail.com", displayName: "Jamie Santos", role: "info_officer", wardId: null, isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
  { userId: "offline-er-nurse", email: "emergency_nurse@gmail.com", displayName: "Taylor Reyes", role: "emergency_nurse", wardId: null, isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
  { userId: "offline-cashier", email: "cashier@gmail.com", displayName: "Casey Cruz", role: "cashier", wardId: null, isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
  { userId: "offline-pharmacy", email: "pharmacy@gmail.com", displayName: "Jordan Garcia", role: "pharmacy", wardId: null, isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
  { userId: "offline-lab", email: "laboratory@gmail.com", displayName: "Riley Flores", role: "lab", wardId: null, isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
  { userId: "offline-nurse-er", email: "nurse_er@gmail.com", displayName: "Avery Torres", role: "nurse_station", wardId: "e073038e-a976-4c7a-88ca-eb5c3418d287", isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
  { userId: "offline-nurse-female", email: "nurse_female@gmail.com", displayName: "Morgan Lopez", role: "nurse_station", wardId: "6e91afb0-e446-4c2a-b1d4-fb4857f193c1", isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
  { userId: "offline-nurse-male", email: "nurse_male@gmail.com", displayName: "Cameron Diaz", role: "nurse_station", wardId: "c46c25cc-f9b9-47ff-83d5-47e8ee022766", isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
  { userId: "offline-nurse-pediatric", email: "nurse_pediatric@gmail.com", displayName: "Skyler Ramos", role: "nurse_station", wardId: "945a275d-7b1a-405b-8deb-51ad618a8134", isActive: true, passwordHash: INITIAL_PASSWORD_HASH },
];

const AuthContext = createContext<AuthState | null>(null);

function validRole(value: string): value is StaffRole {
  return ["admin", "info_officer", "emergency_nurse", "cashier", "pharmacy", "lab", "nurse_station"].includes(value);
}

function readAccounts(): DemoAccount[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) as DemoAccount[] : seedAccounts;
  } catch {
    return seedAccounts;
  }
}

async function passwordHash(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function profileFrom(account: DemoAccount): StaffProfile {
  return {
    userId: account.userId,
    email: account.email,
    displayName: account.displayName,
    role: account.role,
    wardId: account.wardId,
    isActive: account.isActive,
  };
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<OfflineSession | null>(null);
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshProfile = useCallback(async () => {
    setProfileLoading(true);
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      const current = raw ? JSON.parse(raw) as OfflineSession : null;
      if (!current || current.expires_at <= Math.floor(Date.now() / 1000)) {
        localStorage.removeItem(SESSION_KEY);
        setSession(null);
        setProfile(null);
        return;
      }
      const account = readAccounts().find((item) => item.userId === current.user.id);
      if (!account || !account.isActive || !validRole(account.role)) {
        localStorage.removeItem(SESSION_KEY);
        setSession(null);
        setProfile(null);
        setError("This demo account is inactive or has no valid staff role.");
        return;
      }
      setSession(current);
      setProfile(profileFrom(account));
      setError(null);
    } catch {
      setSession(null);
      setProfile(null);
      setError("Unable to restore the local demo session.");
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile().finally(() => setLoading(false));
  }, [refreshProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    const account = readAccounts().find((item) => item.email.toLowerCase() === normalizedEmail);
    const suppliedHash = await passwordHash(password);
    if (!account || !account.isActive || account.passwordHash !== suppliedHash) {
      throw new Error("Invalid email or password.");
    }
    const now = Math.floor(Date.now() / 1000);
    const nextSession: OfflineSession = {
      access_token: `offline.${crypto.randomUUID()}`,
      token_type: "bearer",
      expires_in: 60 * 60 * 12,
      expires_at: now + 60 * 60 * 12,
      refresh_token: `offline-refresh.${crypto.randomUUID()}`,
      user: { id: account.userId, email: account.email },
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    setProfile(profileFrom(account));
    setError(null);
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (!session) throw new Error("Sign in before changing your password.");
    const accounts = readAccounts();
    const index = accounts.findIndex((item) => item.userId === session.user.id);
    if (index < 0) throw new Error("Demo account not found.");
    accounts[index] = { ...accounts[index], passwordHash: await passwordHash(password) };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
  }, [session]);

  const signOut = useCallback(async () => {
    localStorage.removeItem(SESSION_KEY);
    setSession(null);
    setProfile(null);
    setError(null);
  }, []);

  const value = useMemo(() => ({
    session, profile, loading, profileLoading, configured: true, error,
    signIn, refreshProfile, updatePassword, signOut,
  }), [session, profile, loading, profileLoading, error, signIn, refreshProfile, updatePassword, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}
