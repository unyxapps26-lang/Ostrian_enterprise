import { useState } from "react"
import type { FormEvent } from "react"
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Store,
} from "lucide-react"
import { Link, Navigate, useSearchParams } from "react-router-dom"

import { useAuth } from "@/app/providers/auth-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  normalizeStaffCode,
  STAFF_STORE_STORAGE_KEY,
  staffEmail,
  staffLoginErrorMessage,
} from "@/features/staff/staffAccess"
import { legalAcceptanceMetadata } from "@/features/legal/legalVersion"
import { getAccessMode, setAccessMode } from "@/lib/accessMode"
import { sendPasswordReset } from "@/features/auth/passwordRecovery"
import { isEmailNotConfirmed, resendConfirmation, signInErrorMessage } from "@/features/auth/emailConfirmation"
import { PRODUCT_NAME } from "@/lib/brand"
import "@/features/site/site.css"

type AuthMode = "sign-in" | "staff" | "sign-up" | "forgot"

// O computador lembra a loja do último fiscal: no dia a dia ele digita só código e senha.
const STAFF_STORE_KEY = STAFF_STORE_STORAGE_KEY

function readStoredStore() {
  try {
    return window.localStorage.getItem(STAFF_STORE_KEY) ?? ""
  } catch {
    return ""
  }
}

export function LoginPage() {
  const { session, signIn, signUp } = useAuth()
  const [searchParams] = useSearchParams()
  // O link de entrada do fiscal (/login?loja=xxx) já traz a loja. Sem link, o computador que já
  // recebeu um fiscal abre direto na entrada do fiscal; os outros, no login da empresa.
  const linkStore = normalizeStaffCode(searchParams.get("loja") ?? "")
  // O site (/site) manda para /login?modo=cadastro: abre direto em "Criar conta".
  const [mode, setMode] = useState<AuthMode>(() =>
    searchParams.get("modo") === "cadastro"
      ? "sign-up"
      : linkStore || readStoredStore()
        ? "staff"
        : "sign-in"
  )
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [acceptedLegal, setAcceptedLegal] = useState(false)
  const [staffStore, setStaffStore] = useState(() => linkStore || readStoredStore())
  const [staffCode, setStaffCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // E-mail que ainda precisa confirmar: mostra o botão de reenviar o link.
  const [pendingConfirmation, setPendingConfirmation] = useState<string | null>(null)
  const [resending, setResending] = useState(false)

  if (session) {
    if (!getAccessMode()) setAccessMode("system")
    return <Navigate to="/app" replace />
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setMessage(null)
    setPendingConfirmation(null)

    if (mode === "sign-up" && password !== confirmPassword) {
      setError("As senhas não conferem.")
      return
    }

    if (mode === "sign-up" && password.length < 8) {
      setError("A senha precisa ter pelo menos 8 caracteres.")
      return
    }

    if (mode === "sign-up" && !acceptedLegal) {
      setError("Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.")
      return
    }

    setIsSubmitting(true)

    try {
      if (mode === "forgot") {
        await sendPasswordReset(email)
        setMessage(
          "Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. Confira também a caixa de spam."
        )
        return
      }

      if (mode === "sign-up") {
        const result = await signUp(email, password, legalAcceptanceMetadata())

        if (result.needsEmailConfirmation) {
          setMessage(
            `Enviamos um link de confirmação para ${email.trim()}. Abra o e-mail (confira também o spam) e clique em “Confirmar e-mail” para entrar.`
          )
          setPendingConfirmation(email.trim())
          setPassword("")
          setConfirmPassword("")
        }

        return
      }

      if (mode === "staff") {
        await signIn(staffEmail(staffStore, staffCode), password)
        try {
          window.localStorage.setItem(STAFF_STORE_KEY, normalizeStaffCode(staffStore))
        } catch {
          // sem armazenamento local: o fiscal digita a loja na próxima vez
        }
        return
      }

      await signIn(email, password)
    } catch (authError) {
      if (mode !== "staff" && isEmailNotConfirmed(authError)) setPendingConfirmation(email.trim())
      setError(mode === "staff" ? staffLoginErrorMessage(authError) : signInErrorMessage(authError))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function resend() {
    if (!pendingConfirmation) return
    setResending(true)
    setError(null)
    try {
      await resendConfirmation(pendingConfirmation)
      setMessage(`Enviamos outro link para ${pendingConfirmation}. Confira também o spam.`)
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : "Não foi possível reenviar.")
    } finally {
      setResending(false)
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError(null)
    setMessage(null)
    setPendingConfirmation(null)
    setConfirmPassword("")
  }

  const modeCopy: Record<AuthMode, { title: string; subtitle: string }> = {
    "sign-in": {
      title: `Entrar no ${PRODUCT_NAME}`,
      subtitle: "Acesse o painel com o email da sua conta.",
    },
    staff: {
      title: "Entrada da equipe",
      subtitle: "Use o código da loja e o seu código de acesso.",
    },
    "sign-up": {
      title: "Criar conta",
      subtitle: "Cadastre-se e configure a empresa em seguida.",
    },
    forgot: {
      title: "Recuperar senha",
      subtitle: "Informe o e-mail da conta. Enviaremos um link para você criar uma nova senha.",
    },
  }

  const tabs: { value: AuthMode; label: string }[] = [
    { value: "sign-in", label: "Entrar" },
    { value: "sign-up", label: "Criar conta" },
  ]

  return (
    <main className="site-root relative flex min-h-screen flex-col overflow-hidden !bg-[#0b1020]">
      <LoginBackdrop />

      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-5">
        <Link to="/" aria-label={`${PRODUCT_NAME}: conheça a plataforma`}>
          <Brand />
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="size-4" />
          <span className="hidden sm:inline">Conheça a plataforma</span>
          <span className="sm:hidden">Site</span>
        </Link>
      </header>

      <section className="relative flex flex-1 flex-col items-center justify-center px-4 py-8">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            {mode === "sign-up" ? (
              <>
                Comece <span className="site-gradient-text">agora mesmo.</span>
              </>
            ) : mode === "staff" ? (
              <>
                Bom trabalho <span className="site-gradient-text">hoje!</span>
              </>
            ) : (
              <>
                Que bom te ver <span className="site-gradient-text">de novo.</span>
              </>
            )}
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {mode === "sign-up"
              ? "14 dias grátis para conhecer tudo, sem cartão."
              : "A gestão e a operação da sua loja, numa tela só."}
          </p>
        </div>

        <Card className="relative w-full max-w-md overflow-hidden rounded-3xl border-0 bg-white shadow-[0_30px_80px_-20px_rgb(0_0_0/0.6)] ring-1 ring-white/10">
          <div aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-400" />
          <CardHeader className="space-y-1 pt-7">
            <CardTitle className="text-xl">{modeCopy[mode].title}</CardTitle>
            <p className="text-sm text-[color:var(--text-muted)]">{modeCopy[mode].subtitle}</p>
          </CardHeader>
          <CardContent>
            {mode === "staff" || mode === "forgot" ? null : (
              <div
                role="tablist"
                aria-label="Tipo de acesso"
                className="mb-5 grid grid-cols-2 rounded-full border border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] p-1"
              >
                {tabs.map((tab) => (
                  <Button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={mode === tab.value}
                    variant={mode === tab.value ? "default" : "ghost"}
                    onClick={() => changeMode(tab.value)}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            )}

            <form className="space-y-4" onSubmit={handleSubmit}>
              {mode === "staff" ? (
                <>
                  <div className="space-y-2">
                    <label className="text-sm font-medium" htmlFor="staff-store">
                      Código da loja
                    </label>
                    <Input
                      id="staff-store"
                      value={staffStore}
                      onChange={(event) => setStaffStore(normalizeStaffCode(event.target.value))}
                      placeholder="ex.: loja01"
                      autoComplete="off"
                      autoCapitalize="none"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium" htmlFor="staff-code">
                      Código de acesso
                    </label>
                    <Input
                      id="staff-code"
                      value={staffCode}
                      onChange={(event) => setStaffCode(normalizeStaffCode(event.target.value))}
                      placeholder="Seu código de acesso"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoFocus={Boolean(staffStore)}
                      required
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <label className="text-sm font-medium" htmlFor="email">
                    Email
                  </label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="voce@empresa.com.br"
                    autoComplete="email"
                    required
                  />
                </div>
              )}

              {mode === "forgot" ? null : (
                <PasswordField
                  id="password"
                  label="Senha"
                  value={password}
                  onChange={setPassword}
                  autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
                  hint={mode === "sign-up" ? "Mínimo de 8 caracteres." : undefined}
                />
              )}

              {mode === "sign-in" ? (
                <div className="-mt-2 text-right">
                  <button
                    type="button"
                    onClick={() => changeMode("forgot")}
                    className="text-xs font-medium text-[color:var(--primary)] hover:underline"
                  >
                    Esqueci minha senha
                  </button>
                </div>
              ) : null}

              {mode === "sign-up" ? (
                <PasswordField
                  id="confirm-password"
                  label="Confirmar senha"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  autoComplete="new-password"
                />
              ) : null}

              {mode === "sign-up" ? (
                <label className="flex items-start gap-2.5 text-sm text-[color:var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={acceptedLegal}
                    onChange={(event) => setAcceptedLegal(event.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-[color:var(--primary)]"
                    required
                  />
                  <span>
                    Li e aceito os{" "}
                    <Link to="/termos" target="_blank" className="font-medium text-[color:var(--primary)] underline">
                      Termos de Uso
                    </Link>{" "}
                    e a{" "}
                    <Link to="/privacidade" target="_blank" className="font-medium text-[color:var(--primary)] underline">
                      Política de Privacidade
                    </Link>
                    .
                  </span>
                </label>
              ) : null}

              {error ? (
                <div
                  role="alert"
                  className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300"
                >
                  {error}
                </div>
              ) : null}

              {message ? (
                <div
                  role="status"
                  className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300"
                >
                  {message}
                </div>
              ) : null}

              {pendingConfirmation ? (
                <button
                  type="button"
                  disabled={resending}
                  onClick={() => void resend()}
                  className="text-sm font-medium text-[color:var(--primary)] underline disabled:opacity-60"
                >
                  {resending ? "Reenviando..." : "Reenviar e-mail de confirmação"}
                </button>
              ) : null}

              <Button className="w-full" type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Aguarde...
                  </>
                ) : (
                  <>
                    {mode === "sign-up" ? "Criar conta" : mode === "forgot" ? "Enviar link" : "Entrar"}
                    <ArrowRight className="size-4" />
                  </>
                )}
              </Button>
            </form>

            {mode === "forgot" ? (
              <div className="mt-5 space-y-3">
                <p className="text-xs text-[color:var(--text-muted)]">
                  Fiscal com acesso por código: a senha é trocada pelo gerente da loja, em Fiscais.
                </p>
                <button
                  type="button"
                  onClick={() => changeMode("sign-in")}
                  className="inline-flex items-center gap-1.5 text-sm text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)]"
                >
                  <ArrowLeft className="size-4" />
                  Voltar para o login
                </button>
              </div>
            ) : mode === "staff" ? (
              <button
                type="button"
                onClick={() => changeMode("sign-in")}
                className="mt-5 inline-flex items-center gap-1.5 text-sm text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)]"
              >
                <ArrowLeft className="size-4" />
                Entrar com email da empresa
              </button>
            ) : mode === "sign-in" ? (
              <div className="mt-5 border-t border-[color:var(--border-soft)] pt-4">
                <button
                  type="button"
                  onClick={() => changeMode("staff")}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-[color:var(--bg-surface-soft)]"
                >
                  <Store className="size-4 shrink-0 text-[color:var(--text-muted)]" />
                  <span>
                    <span className="font-medium">Faz parte da equipe de uma loja?</span>{" "}
                    <span className="text-[color:var(--text-muted)]">
                      Entre com o código da loja.
                    </span>
                  </span>
                </button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </section>

      <footer className="relative mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-6 py-6 text-xs text-slate-500 sm:flex-row">
        <span>
          © {new Date().getFullYear()} {PRODUCT_NAME}
        </span>
        <nav aria-label="Links do site" className="flex flex-wrap justify-center gap-5">
          <Link to="/" className="transition hover:text-white">
            Conheça o {PRODUCT_NAME}
          </Link>
          <Link to="/termos" className="transition hover:text-white">
            Termos de Uso
          </Link>
          <Link to="/privacidade" className="transition hover:text-white">
            Política de Privacidade
          </Link>
        </nav>
      </footer>
    </main>
  )
}

function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-xl bg-[color:var(--primary)] text-white shadow-[0_6px_18px_-6px_rgb(79_70_229/0.9)]">
        <Activity className="size-5" />
      </span>
      <span className="font-semibold text-white">{PRODUCT_NAME}</span>
    </span>
  )
}

/** O mesmo fundo do site: grade sutil e brilho nas cores da marca. */
function LoginBackdrop() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse at 50% 40%, black 15%, transparent 70%)",
        }}
      />
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/3 size-[40rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-600/25 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-40 -right-40 size-[30rem] rounded-full bg-violet-600/20 blur-3xl" />
    </>
  )
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  hint,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  hint?: string
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          minLength={6}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          className="pr-10"
          required
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-full text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)]"
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          title={visible ? "Ocultar senha" : "Mostrar senha"}
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {hint ? <p className="text-xs text-[color:var(--text-muted)]">{hint}</p> : null}
    </div>
  )
}
