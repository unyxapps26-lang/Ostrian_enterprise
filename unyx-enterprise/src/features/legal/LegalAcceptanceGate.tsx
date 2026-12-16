import { useState } from "react"
import { FileCheck2, Loader2 } from "lucide-react"
import { Link } from "react-router-dom"

import { useAuth } from "@/app/providers/auth-context"
import { Button } from "@/components/ui/button"
import { supabase } from "@/lib/supabase"

import { LEGAL_VERSION_LABEL, legalAcceptanceMetadata } from "./legalVersion"

/**
 * Bloqueia o sistema até o usuário aceitar a versão vigente dos Termos de Uso e da Política de
 * Privacidade. Vale para contas antigas e para quando a versão dos documentos muda.
 */
export function LegalAcceptanceGate() {
  const { signOut } = useAuth()
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function accept() {
    setSaving(true)
    setError(null)
    // Ao gravar, o Supabase avisa a sessão (USER_UPDATED) e o sistema libera sozinho.
    const { error: updateError } = await supabase.auth.updateUser({ data: legalAcceptanceMetadata() })
    if (updateError) {
      setError("Não foi possível registrar o aceite. Verifique a conexão e tente de novo.")
      setSaving(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[color:var(--bg-app)] p-6">
      <div className="w-full max-w-lg rounded-3xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-7 shadow-[0_20px_48px_rgb(15_23_42/0.10)]">
        <div className="flex size-11 items-center justify-center rounded-2xl bg-[color:var(--accent)] text-[color:var(--primary)]">
          <FileCheck2 className="size-5" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-[color:var(--text-primary)]">
          Termos de Uso e Política de Privacidade
        </h1>
        <p className="mt-2 text-sm leading-6 text-[color:var(--text-muted)]">
          Para continuar usando o Ostrian Enterprise, leia e aceite a versão de {LEGAL_VERSION_LABEL} dos nossos
          documentos. Eles explicam as regras de uso, a cobrança e como tratamos os dados pessoais.
        </p>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <Link
            to="/termos"
            target="_blank"
            className="rounded-2xl border border-[color:var(--border-soft)] px-4 py-3 text-sm font-medium text-[color:var(--text-primary)] hover:bg-[color:var(--bg-surface-soft)]"
          >
            Ler os Termos de Uso ↗
          </Link>
          <Link
            to="/privacidade"
            target="_blank"
            className="rounded-2xl border border-[color:var(--border-soft)] px-4 py-3 text-sm font-medium text-[color:var(--text-primary)] hover:bg-[color:var(--bg-surface-soft)]"
          >
            Ler a Política de Privacidade ↗
          </Link>
        </div>

        <label className="mt-5 flex items-start gap-2.5 text-sm text-[color:var(--text-secondary)]">
          <input
            type="checkbox"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[color:var(--primary)]"
          />
          Li e aceito os Termos de Uso e a Política de Privacidade.
        </label>

        {error ? (
          <div role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </div>
        ) : null}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => void signOut()} disabled={saving}>
            Sair
          </Button>
          <Button onClick={() => void accept()} disabled={!checked || saving} title={checked ? undefined : "Marque a caixa de aceite para continuar"}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Aceitar e continuar
          </Button>
        </div>
      </div>
    </main>
  )
}
