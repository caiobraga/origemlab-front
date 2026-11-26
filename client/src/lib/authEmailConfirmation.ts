import { supabase } from "@/lib/supabase";
import { markPendingAuthFlow } from "@/lib/authCallbackUrl";
import { translateSupabaseAuthError } from "@/lib/authErrorTranslations";

/**
 * Base URL do front para links de confirmação.
 * Prefira VITE_APP_BASE_URL em produção (domínio canônico no allowlist do Supabase).
 */
export function getAppOrigin(): string {
  const configured = String(import.meta.env.VITE_APP_BASE_URL || "")
    .trim()
    .replace(/\/$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/$/, "");
  }
  return "";
}

/**
 * URL para onde o Supabase redireciona após o usuário clicar no link do email.
 * Deve estar em Authentication → URL Configuration → Redirect URLs.
 */
export function getEmailConfirmRedirectUrl(): string {
  const origin = getAppOrigin();
  return origin ? `${origin}/auth/callback` : "/auth/callback";
}

/** Redirect do email de recuperação de senha (allowlist no Supabase). */
export function getPasswordResetRedirectUrl(): string {
  const origin = getAppOrigin();
  // Site URL do Supabase costuma ser a home — main.tsx redireciona ?code= para /redefinir-senha.
  return origin ? `${origin}/redefinir-senha` : "/redefinir-senha";
}

/** Erro de envio de e-mail do Supabase → mensagem pt-BR (falhas de SMTP/535 incluídas na tradução). */
function smtpAwareError(error: { message?: string } | null): Error | null {
  if (!error) return null;
  return new Error(translateSupabaseAuthError(error, "Não foi possível enviar o e-mail. Tente novamente."));
}

export async function resendSignupConfirmationEmail(
  email: string,
): Promise<{ error: Error | null }> {
  const trimmed = email.trim();
  if (!trimmed) {
    return { error: new Error("Informe seu email.") };
  }
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: trimmed,
    options: {
      emailRedirectTo: getEmailConfirmRedirectUrl(),
    },
  });
  if (!error) markPendingAuthFlow("signup");
  return { error: smtpAwareError(error) };
}

export async function requestPasswordResetEmail(
  email: string,
): Promise<{ error: Error | null }> {
  const trimmed = email.trim();
  if (!trimmed) {
    return { error: new Error("Informe seu email.") };
  }
  const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
    redirectTo: getPasswordResetRedirectUrl(),
  });
  return { error: smtpAwareError(error) };
}

/**
 * Cadastro com email de conta JÁ CONFIRMADA: o Supabase devolve um user fantasma sem
 * identities (proteção anti-enumeração) e não envia email nenhum — nem o /resend envia.
 * (Conta existente ainda não confirmada recebe a confirmação de novo e volta com identities.)
 */
export function isExistingConfirmedSignup(user: {
  identities?: unknown[] | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
} | null): boolean {
  if (!user) return false;
  const identities = user.identities;
  return Array.isArray(identities) && identities.length === 0;
}
