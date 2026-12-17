import type { User } from "@supabase/supabase-js"

/**
 * Versão vigente dos Termos de Uso e da Política de Privacidade. Ao mudar o texto de forma
 * relevante, troque a data: todo usuário verá a tela de aceite de novo no próximo acesso.
 */
export const LEGAL_VERSION = "2026-12-17"
export const LEGAL_VERSION_LABEL = "17 de dezembro de 2026"

export const LEGAL_OWNER = "Marco Aurelio C. Prudente"
export const LEGAL_CONTACT_EMAIL = "unyx.atlas@gmail.com"

/** O aceite fica gravado nos metadados da conta (auth.users.raw_user_meta_data), com data e hora. */
export function legalAcceptanceMetadata() {
  return {
    terms_version: LEGAL_VERSION,
    privacy_version: LEGAL_VERSION,
    legal_accepted_at: new Date().toISOString(),
  }
}

export function hasAcceptedCurrentLegal(user: Pick<User, "user_metadata"> | null | undefined) {
  const metadata = user?.user_metadata ?? {}
  return metadata.terms_version === LEGAL_VERSION && metadata.privacy_version === LEGAL_VERSION
}
