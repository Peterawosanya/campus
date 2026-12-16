import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { campusRequest, type Account } from '@/lib/campus-api';
import type { UserProfile, SchoolMembership, School, SchoolRole, SchoolType } from '@/types';
import { highestRole, uniqueRoles } from '@/config/permissions';

interface Registration {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  schoolName: string;
  schoolType: SchoolType;
  shortName: string;
  address: string;
}

interface AuthContextValue {
  session: Account | null;
  user: Account['user'] | null;
  profile: UserProfile | null;
  memberships: (SchoolMembership & { schools?: School })[];
  activeSchool: School | null;
  activeRole: SchoolRole | null;
  activeRoles: SchoolRole[];
  loading: boolean;
  setActiveSchoolId: (schoolId: string) => void;
  setActiveRole: (role: SchoolRole) => void;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (details: Registration) => Promise<{ error: string | null }>;
  signOut: () => Promise<{ error: string | null }>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const ACTIVE_SCHOOL_KEY = 'campusos_active_school';
const ACTIVE_ROLE_KEY = 'campusos_active_role';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Account | null>(null);
  const { user = null, profile = null, memberships = [] } = session ?? {};
  const [activeSchoolId, setActiveSchoolIdState] = useState<string | null>(null);
  const [activeRoleState, setActiveRoleState] = useState<SchoolRole | null>(null);
  const [loading, setLoading] = useState(true);

  const applyAccount = (account: Account | null) => {
    setSession(account);
    const rows = account?.memberships ?? [];
    const schools = rows.map((m) => m.schools).filter(Boolean) as School[];
    const uniqueSchoolIds = [...new Set(schools.map((s) => s.id))];
    const storedSchool = localStorage.getItem(ACTIVE_SCHOOL_KEY);
    const nextSchoolId =
      storedSchool && uniqueSchoolIds.includes(storedSchool)
        ? storedSchool
        : uniqueSchoolIds[0] ?? null;

    setActiveSchoolIdState(nextSchoolId);

    const rolesForSchool = uniqueRoles(
      rows.filter((m) => m.school_id === nextSchoolId).map((m) => m.role),
    );
    const storedRole = localStorage.getItem(ACTIVE_ROLE_KEY) as SchoolRole | null;
    const nextRole =
      storedRole && rolesForSchool.includes(storedRole)
        ? storedRole
        : highestRole(rolesForSchool);

    setActiveRoleState(nextRole);
  };

  useEffect(() => {
    const controller = new AbortController();
    campusRequest<{ account: Account | null }>('/auth/session', undefined, controller.signal)
      .then(({ account }) => {
        if (!controller.signal.aborted) applyAccount(account);
      })
      .catch(() => {
        if (!controller.signal.aborted) applyAccount(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const setActiveSchoolId = (schoolId: string) => {
    localStorage.setItem(ACTIVE_SCHOOL_KEY, schoolId);
    setActiveSchoolIdState(schoolId);
    const rolesForSchool = uniqueRoles(
      memberships.filter((m) => m.school_id === schoolId).map((m) => m.role),
    );
    const nextRole = highestRole(rolesForSchool);
    setActiveRoleState(nextRole);
    if (nextRole) localStorage.setItem(ACTIVE_ROLE_KEY, nextRole);
    else localStorage.removeItem(ACTIVE_ROLE_KEY);
  };

  const setActiveRole = (role: SchoolRole) => {
    localStorage.setItem(ACTIVE_ROLE_KEY, role);
    setActiveRoleState(role);
  };

  const authenticate = async (path: string, details: object) => {
    try {
      applyAccount(await campusRequest<Account>(path, details));
      return { error: null };
    } catch (error) {
      return { error: (error as Error).message };
    }
  };

  const signIn = (email: string, password: string) => authenticate('/auth/login', { email, password });
  const signUp = (details: Registration) => authenticate('/auth/register', details);

  const signOut = async () => {
    try {
      await campusRequest('/auth/logout', {});
      localStorage.removeItem(ACTIVE_SCHOOL_KEY);
      localStorage.removeItem(ACTIVE_ROLE_KEY);
      applyAccount(null);
      return { error: null };
    } catch (error) {
      return { error: (error as Error).message };
    }
  };

  const refresh = async () => {
    const { account } = await campusRequest<{ account: Account | null }>('/auth/session');
    applyAccount(account);
  };

  const activeSchool = memberships.find((m) => m.school_id === activeSchoolId)?.schools ?? null;
  const activeRoles = uniqueRoles(
    memberships.filter((m) => m.school_id === activeSchoolId).map((m) => m.role),
  );
  const activeRole =
    activeRoleState && activeRoles.includes(activeRoleState)
      ? activeRoleState
      : highestRole(activeRoles);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        memberships,
        activeSchool,
        activeRole,
        activeRoles,
        loading,
        setActiveSchoolId,
        setActiveRole,
        signIn,
        signUp,
        signOut,
        refresh,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
