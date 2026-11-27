import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getUserProfile, type UserProfile } from "@/lib/userProfile";

type UserProfileContextValue = {
  profile: UserProfile | null;
  loading: boolean;
  refetch: () => Promise<void>;
  /** Aplica no estado local um patch já gravado no banco (sem esperar a releitura). */
  applyLocalPatch: (patch: Partial<UserProfile>) => void;
};

const UserProfileContext = createContext<UserProfileContextValue | null>(null);

/**
 * Provider único do perfil — Header, menu e páginas compartilham o mesmo estado.
 * Após editar o perfil, chame `refetch()` ou `notifyProfileUpdated()`.
 */
export function UserProfileProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // Só a leitura mais recente vale: uma leitura antiga (iniciada antes de um save) que
  // chegasse depois sobrescrevia o perfil novo — ex.: onboarding_completed voltava a false
  // logo após "Pular e ir ao painel" e o painel devolvia a pessoa ao onboarding.
  const seqRef = useRef(0);

  const fetchProfile = useCallback(async () => {
    const seq = ++seqRef.current;
    if (!user) {
      setProfile(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const userProfile = await getUserProfile(user);
      if (seq === seqRef.current) setProfile(userProfile);
    } catch (error) {
      console.error("Erro ao carregar perfil:", error);
      if (seq === seqRef.current) setProfile(null);
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    const onInvalidate = () => {
      if (user) void fetchProfile();
    };
    window.addEventListener("origemlab:profile-updated", onInvalidate);
    return () => window.removeEventListener("origemlab:profile-updated", onInvalidate);
  }, [user, fetchProfile]);

  const refetch = useCallback(async () => {
    await fetchProfile();
  }, [fetchProfile]);

  const applyLocalPatch = useCallback((patch: Partial<UserProfile>) => {
    seqRef.current += 1; // descarta leituras em andamento (trariam o valor antigo)
    setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
    setLoading(false);
  }, []);

  const value = useMemo(
    () => ({ profile, loading, refetch, applyLocalPatch }),
    [profile, loading, refetch, applyLocalPatch],
  );

  return (
    <UserProfileContext.Provider value={value}>{children}</UserProfileContext.Provider>
  );
}

/**
 * Hook para acessar o perfil do usuário atual (tabela profiles).
 * refetch: força nova leitura do banco (ex.: após editar perfil).
 */
export function useUserProfile(): UserProfileContextValue {
  const ctx = useContext(UserProfileContext);
  if (!ctx) {
    return {
      profile: null,
      loading: false,
      refetch: async () => {},
      applyLocalPatch: () => {},
    };
  }
  return ctx;
}

/** Dispara atualização global do perfil (Header / menu Empresas etc.). */
export function notifyProfileUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("origemlab:profile-updated"));
  }
}
