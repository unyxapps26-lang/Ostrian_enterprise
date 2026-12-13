import { useMemo, useState } from "react"
import { Ban, CheckCircle2, Copy, Eye, EyeOff, KeyRound, Pencil, Plus, Trash2, Wand2 } from "lucide-react"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import {
  isValidStaffCode,
  normalizeStaffCode,
  STAFF_CASHIER_PRESET,
  STAFF_KIND_LABEL,
  STAFF_RESTAURANT_CASHIER_PRESET,
  STAFF_WAITER_PRESET,
  staffKindPreset,
  type StaffKind,
  STAFF_PASSWORD_MIN,
  STAFF_PERMISSION_KEYS,
  isStaffProfile,
} from "@/features/staff/staffAccess"
import {
  useBranches,
  useCreateStaffMember,
  useRemoveStaffMember,
  useSetStaffActive,
  useSetStaffPassword,
  useStaffStoreCode,
  useUpdateStaffProfile,
  useUserProfiles,
  useOrganization,
} from "@/hooks/useUnyxData"
import { PERMISSION_GROUP, PERMISSION_LABEL, type PermissionKey } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import type { UserProfile } from "@/types/domain"

const NO_BRANCH = "__none__"

/** Senha fácil de ditar: 8 dígitos. */
function generatePassword() {
  const values = new Uint32Array(1)
  crypto.getRandomValues(values)
  return String(10000000 + (values[0] % 90000000))
}

function PermissionPicker({
  value,
  onChange,
  restaurant,
}: {
  value: Set<PermissionKey>
  onChange: (next: Set<PermissionKey>) => void
  restaurant: boolean
}) {
  const toggle = (key: PermissionKey) => {
    const next = new Set(value)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onChange(next)
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Telas liberadas ({value.size})</span>
        <div className="flex gap-2">
          {restaurant ? (
            <>
              <Button type="button" size="sm" variant="outline" onClick={() => onChange(new Set(STAFF_RESTAURANT_CASHIER_PRESET))}>
                Sugestão: caixa
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => onChange(new Set(STAFF_WAITER_PRESET))}>
                Sugestão: garçom
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => onChange(new Set(STAFF_CASHIER_PRESET))}>
              Sugestão: fiscal de caixa
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(new Set())}>
            Limpar
          </Button>
        </div>
      </div>
      {Object.entries(PERMISSION_GROUP).map(([group, keys]) => {
        const allowed = keys.filter((key) => STAFF_PERMISSION_KEYS.includes(key))
        if (allowed.length === 0) return null
        return (
          <div key={group}>
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{group}</div>
            <div className="grid gap-1 sm:grid-cols-2">
              {allowed.map((key) => (
                <label
                  key={key}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition-colors",
                    value.has(key)
                      ? "border-[color:var(--primary)] bg-[color:var(--bg-surface-soft)]"
                      : "border-[color:var(--border-soft)]"
                  )}
                >
                  <input type="checkbox" checked={value.has(key)} onChange={() => toggle(key)} />
                  {PERMISSION_LABEL[key]}
                </label>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function PasswordField({
  value,
  onChange,
  label,
  initiallyVisible = false,
}: {
  value: string
  onChange: (value: string) => void
  label: string
  initiallyVisible?: boolean
}) {
  const [visible, setVisible] = useState(initiallyVisible)
  return (
    <div className="space-y-1 text-sm">
      <label className="font-medium" htmlFor={`pw-${label}`}>
        {label}
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input
            id={`pw-${label}`}
            type={visible ? "text" : "password"}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={`Mínimo ${STAFF_PASSWORD_MIN} caracteres`}
            autoComplete="new-password"
          />
          <button
            type="button"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-label={visible ? "Esconder a senha" : "Mostrar a senha"}
            onClick={() => setVisible((current) => !current)}
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <Button
          type="button"
          variant="outline"
          title="Gerar uma senha de 8 números"
          onClick={() => {
            onChange(generatePassword())
            setVisible(true)
          }}
        >
          <Wand2 className="size-4" />
          Gerar
        </Button>
      </div>
    </div>
  )
}

function CreateStaffDialog({
  open,
  onClose,
  store,
  defaultBranchId,
  kind,
}: {
  open: boolean
  onClose: () => void
  store: string | undefined
  defaultBranchId: string | null
  kind: StaffKind
}) {
  const noun = STAFF_KIND_LABEL[kind]
  // Caixa e garçom (restaurante) já vêm com as telas certas; fiscal escolhe tela por tela.
  const restaurant = kind !== "fiscal"
  const branches = useBranches()
  const create = useCreateStaffMember()
  const [name, setName] = useState("")
  const [jobTitle, setJobTitle] = useState("")
  const [code, setCode] = useState("")
  const [codeTouched, setCodeTouched] = useState(false)
  const [password, setPassword] = useState(generatePassword)
  const [branchChoice, setBranchChoice] = useState(defaultBranchId ?? NO_BRANCH)
  const [perms, setPerms] = useState<Set<PermissionKey>>(new Set(staffKindPreset(kind)))
  const [customizing, setCustomizing] = useState(!restaurant)
  const [created, setCreated] = useState<{ name: string; code: string; password: string } | null>(null)

  const branchList = branches.data ?? []
  // Uma filial só: é ela. Caixa e garçom sempre ficam presos a uma filial (filiais não se misturam).
  const branchId = branchChoice === NO_BRANCH && branchList.length === 1 ? branchList[0].id : branchChoice
  const needsBranch = restaurant && branchList.length > 1 && branchId === NO_BRANCH

  const missing = [
    name.trim().length < 2 ? "o nome" : null,
    !isValidStaffCode(code) ? "o código de acesso" : null,
    password.length < STAFF_PASSWORD_MIN ? `a senha (mínimo ${STAFF_PASSWORD_MIN})` : null,
    needsBranch ? "a filial" : null,
    perms.size === 0 ? "pelo menos uma tela" : null,
  ].filter((item): item is string => item !== null)

  const changeName = (value: string) => {
    setName(value)
    // Sugere o código pelo primeiro nome até a pessoa mexer no código.
    if (!codeTouched) setCode(normalizeStaffCode(value.trim().split(/\s+/)[0] ?? ""))
  }

  const save = async () => {
    if (missing.length > 0) return
    try {
      await create.mutateAsync({
        name,
        job_title: restaurant ? (kind === "waiter" ? "Garçom" : "Caixa") : jobTitle,
        login_code: code,
        password,
        branch_id: branchId === NO_BRANCH ? null : branchId,
        permissions: [...perms],
      })
      setCreated({ name: name.trim(), code, password })
    } catch {
      // O hook já mostra o erro em toast.
    }
  }

  const copyAccess = async () => {
    if (!created) return
    const text = [`Loja: ${store ?? ""}`, `Código: ${created.code}`, `Senha: ${created.password}`].join("\n")
    try {
      await navigator.clipboard.writeText(text)
      toast.success("Dados de acesso copiados.")
    } catch {
      toast.error("Não foi possível copiar. Anote os dados mostrados na tela.")
    }
  }

  if (created) {
    return (
      <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-emerald-600" />
              Acesso criado
            </DialogTitle>
            <DialogDescription>
              Passe estes dados para {created.name}. A senha não aparece de novo depois de fechar.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border bg-[color:var(--bg-surface-soft)] p-4 text-sm">
            <dt className="text-muted-foreground">Loja</dt>
            <dd className="font-mono font-semibold">{store ?? "—"}</dd>
            <dt className="text-muted-foreground">Código</dt>
            <dd className="font-mono font-semibold">{created.code}</dd>
            <dt className="text-muted-foreground">Senha</dt>
            <dd className="font-mono font-semibold">{created.password}</dd>
          </dl>
          <DialogFooter>
            <Button variant="outline" onClick={() => void copyAccess()}>
              <Copy className="size-4" />
              Copiar
            </Button>
            <Button onClick={onClose}>Concluir</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="flex max-h-[92vh] max-w-lg flex-col">
        <DialogHeader>
          <DialogTitle>Novo {noun}</DialogTitle>
          <DialogDescription>
            Entra com o código da loja{store ? <b className="font-mono text-foreground"> {store}</b> : null}, o código
            de acesso e a senha. Não precisa de e-mail.
          </DialogDescription>
        </DialogHeader>
        <form
          id="create-staff"
          className="flex-1 space-y-4 overflow-y-auto pr-1"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Nome</span>
            <Input autoFocus value={name} onChange={(event) => changeName(event.target.value)} placeholder={`Nome do ${noun}`} />
          </label>
          {!restaurant ? (
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Função</span>
              <Input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} placeholder="Ex.: Fiscal de caixa" />
            </label>
          ) : null}
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Código de acesso</span>
            <Input
              value={code}
              onChange={(event) => {
                setCodeTouched(true)
                setCode(normalizeStaffCode(event.target.value))
              }}
              placeholder="Ex.: joao"
              autoComplete="off"
              className="font-mono"
            />
            <span className="text-xs text-muted-foreground">
              Sai do primeiro nome; troque se já existir. Só letras e números, de 2 a 20.
            </span>
          </label>
          <PasswordField value={password} onChange={setPassword} label="Senha" initiallyVisible />
          {branchList.length > 1 ? (
            <div className="space-y-1 text-sm">
              <span className="font-medium">Filial</span>
              <Select
                value={branchId}
                onValueChange={setBranchChoice}
                aria-label="Filial"
                options={[
                  ...(restaurant ? [] : [{ value: NO_BRANCH, label: "Sem filial definida" }]),
                  ...branchList.map((branch) => ({ value: branch.id, label: branch.name })),
                ]}
                placeholder="Escolha a filial"
              />
            </div>
          ) : null}
          {customizing ? (
            <PermissionPicker value={perms} onChange={setPerms} restaurant={restaurant} />
          ) : (
            <div className="flex items-start justify-between gap-3 rounded-xl border bg-[color:var(--bg-surface-soft)] p-3 text-sm">
              <div className="space-y-1">
                <div className="font-medium">O que o {noun} pode fazer</div>
                <div className="text-muted-foreground">
                  {kind === "waiter"
                    ? "Abre direto nas Mesas: abre comandas, lança pedidos e pede a conta. Não vê valores, não vende no PDV e não mexe no caixa."
                    : "Vende no PDV, recebe as contas das mesas e cuida do caixa (abertura, sangria e fechamento)."}
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {[...perms].map((key) => (
                    <Badge key={key} variant="secondary">
                      {PERMISSION_LABEL[key]}
                    </Badge>
                  ))}
                </div>
              </div>
              <Button type="button" size="sm" variant="ghost" onClick={() => setCustomizing(true)}>
                Personalizar
              </Button>
            </div>
          )}
        </form>
        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {missing.length > 0 ? `Falta ${missing.join(", ")}.` : ""}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form="create-staff" disabled={missing.length > 0 || create.isPending}>
              {create.isPending ? "Cadastrando..." : `Cadastrar ${noun}`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EditStaffDialog({ member, onClose }: { member: UserProfile; onClose: () => void }) {
  const restaurant = useOrganization().data?.segment === "restaurant"
  const branches = useBranches()
  const update = useUpdateStaffProfile()
  const [name, setName] = useState(member.name)
  const [jobTitle, setJobTitle] = useState(member.job_title ?? "")
  const [branchId, setBranchId] = useState(member.branch_id ?? NO_BRANCH)
  const [perms, setPerms] = useState<Set<PermissionKey>>(
    new Set((member.custom_permissions ?? []) as PermissionKey[])
  )
  const canSave = name.trim().length >= 2 && perms.size > 0

  const save = async () => {
    try {
      await update.mutateAsync({
        profileId: member.id,
        name,
        job_title: jobTitle,
        branch_id: branchId === NO_BRANCH ? null : branchId,
        permissions: [...perms],
      })
      onClose()
    } catch {
      // O hook já mostra o erro em toast.
    }
  }

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="flex max-h-[92vh] max-w-xl flex-col">
        <DialogHeader>
          <DialogTitle>Editar {member.name}</DialogTitle>
          <DialogDescription>Código de acesso: {member.login_code}. Para trocar a senha use "Senha".</DialogDescription>
        </DialogHeader>
        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Nome</span>
              <Input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Função</span>
              <Input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} />
            </label>
          </div>
          {branches.data && branches.data.length > 0 ? (
            <div className="space-y-1 text-sm">
              <span className="font-medium">Filial</span>
              <Select
                value={branchId}
                onValueChange={setBranchId}
                aria-label="Filial"
                options={[
                  { value: NO_BRANCH, label: "Sem filial definida" },
                  ...branches.data.map((branch) => ({ value: branch.id, label: branch.name })),
                ]}
              />
            </div>
          ) : null}
          <PermissionPicker value={perms} onChange={setPerms} restaurant={restaurant} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!canSave || update.isPending} onClick={() => void save()}>
            {update.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PasswordDialog({ member, onClose }: { member: UserProfile; onClose: () => void }) {
  const setPassword = useSetStaffPassword()
  const [password, setPasswordValue] = useState("")
  const save = async () => {
    try {
      await setPassword.mutateAsync({ profileId: member.id, password })
      onClose()
    } catch {
      // O hook já mostra o erro em toast.
    }
  }
  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nova senha de {member.name}</DialogTitle>
          <DialogDescription>A senha antiga deixa de valer na hora. Anote a nova para passar à pessoa.</DialogDescription>
        </DialogHeader>
        <PasswordField value={password} onChange={setPasswordValue} label="Nova senha" />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={password.length < STAFF_PASSWORD_MIN || setPassword.isPending}
            onClick={() => void save()}
          >
            {setPassword.isPending ? "Salvando..." : "Trocar senha"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Equipe com acesso por código: fiscais (supermercado e outros) ou caixas e garçons (restaurante).
 * O gerente cadastra nome, função, código de acesso e senha, e escolhe as telas que cada um pode abrir.
 * A pessoa entra pelo link de entrada da loja (ou "Faz parte da equipe de uma loja?" no login), sem e-mail.
 */
export function StaffPage() {
  const { profile } = useAuth()
  const profiles = useUserProfiles()
  const store = useStaffStoreCode()
  const setActive = useSetStaffActive()
  const remove = useRemoveStaffMember()
  const [creating, setCreating] = useState<StaffKind | null>(null)
  const restaurant = useOrganization().data?.segment === "restaurant"
  const [editing, setEditing] = useState<UserProfile | null>(null)
  const [passwordFor, setPasswordFor] = useState<UserProfile | null>(null)

  const members = useMemo(() => (profiles.data ?? []).filter(isStaffProfile), [profiles.data])

  const copyStore = async () => {
    if (!store.data) return
    try {
      await navigator.clipboard.writeText(store.data)
      toast.success("Código da loja copiado.")
    } catch {
      toast.error("Não foi possível copiar. Anote o código mostrado na tela.")
    }
  }

  const loginLink = store.data
    ? `${window.location.origin}/login?loja=${encodeURIComponent(store.data)}`
    : ""

  const copyLoginLink = async () => {
    if (!loginLink) return
    try {
      await navigator.clipboard.writeText(loginLink)
      toast.success("Link de entrada copiado.")
    } catch {
      toast.error("Não foi possível copiar. Anote o link mostrado na tela.")
    }
  }

  const toggleActive = (member: UserProfile) => {
    if (member.active && !window.confirm(`Bloquear o acesso de ${member.name}? Ele não conseguirá mais entrar.`)) {
      return
    }
    setActive.mutate({ profileId: member.id, active: !member.active })
  }

  const confirmRemove = (member: UserProfile) => {
    if (
      !window.confirm(
        `Remover ${member.name}? O acesso é apagado e não dá para desfazer. Para só impedir a entrada, use Bloquear.`
      )
    ) {
      return
    }
    remove.mutate(member.id)
  }

  return (
    <div>
      <PageHeader
        large
        title="Acessos por código"
        description={
          restaurant
            ? "Cadastre caixas e garçons com código e senha e escolha as telas que cada um pode abrir."
            : "Cadastre fiscais com código e senha e escolha as telas que cada um pode abrir."
        }
        action={
          restaurant ? (
            <>
              <Button variant="outline" onClick={() => setCreating("waiter")}>
                <Plus className="size-4" />
                Novo garçom
              </Button>
              <Button onClick={() => setCreating("cashier")}>
                <Plus className="size-4" />
                Novo caixa
              </Button>
            </>
          ) : (
            <Button onClick={() => setCreating("fiscal")}>
              <Plus className="size-4" />
              Novo fiscal
            </Button>
          )
        }
      />

      <div className="space-y-5 p-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Como a equipe entra</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>
                Abra o <b className="text-foreground">link de entrada</b> abaixo nos computadores da loja (vale
                salvar nos favoritos): ele já abre a entrada da equipe com a loja preenchida. Sem o link, na tela
                de login a pessoa clica em <b className="text-foreground">Faz parte da equipe de uma loja?</b>.
              </li>
              <li>
                Informa o <b className="text-foreground">código da loja</b>, o <b className="text-foreground">código de acesso</b> dele e a <b className="text-foreground">senha</b>.
              </li>
              <li>Só vê as telas que você liberou. Tudo o que ele registrar sai com o nome dele.</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">Código da loja:</span>
              {store.isLoading ? (
                <span className="text-muted-foreground">carregando...</span>
              ) : store.isError ? (
                <span className="text-red-600">{store.error.message}</span>
              ) : (
                <>
                  <code className="rounded-lg border border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] px-2.5 py-1 text-base font-semibold tracking-wide">
                    {store.data}
                  </code>
                  <Button size="sm" variant="outline" onClick={() => void copyStore()}>
                    <Copy className="size-4" />
                    Copiar
                  </Button>
                </>
              )}
            </div>
            {loginLink ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">Link de entrada:</span>
                <code className="max-w-full truncate rounded-lg border border-[color:var(--border-soft)] bg-[color:var(--bg-surface-soft)] px-2.5 py-1 text-sm">
                  {loginLink}
                </code>
                <Button size="sm" variant="outline" onClick={() => void copyLoginLink()}>
                  <Copy className="size-4" />
                  Copiar link
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Fiscais cadastrados ({members.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {profiles.isLoading ? (
              <StateBlock type="loading" title="Carregando fiscais" />
            ) : profiles.isError ? (
              <StateBlock type="error" title="Não foi possível carregar os fiscais" description={profiles.error.message} />
            ) : members.length === 0 ? (
              <StateBlock
                title="Nenhum acesso cadastrado"
                description={
                  restaurant
                    ? 'Clique em "Novo caixa" ou "Novo garçom" para criar o primeiro acesso por código e senha.'
                    : 'Clique em "Novo fiscal" para criar o primeiro acesso por código e senha.'
                }
              />
            ) : (
              <ul className="divide-y divide-[color:var(--border-soft)]">
                {members.map((member) => (
                  <li key={member.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold">{member.name}</span>
                        {member.job_title ? <span className="text-sm text-muted-foreground">{member.job_title}</span> : null}
                        <Badge
                          variant="outline"
                          className={cn(
                            "rounded-full",
                            member.active
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                              : "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-300"
                          )}
                        >
                          {member.active ? "Ativo" : "Bloqueado"}
                        </Badge>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Código de acesso: <b className="text-foreground">{member.login_code}</b>
                        {member.branches?.name ? ` · ${member.branches.name}` : ""}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {(member.custom_permissions ?? []).map((key) => (
                          <Badge key={key} variant="outline" className="rounded-full text-[11px]">
                            {PERMISSION_LABEL[key as PermissionKey] ?? key}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    {member.id === profile?.id ? null : (
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="outline" onClick={() => setEditing(member)}>
                          <Pencil className="size-4" />
                          Editar
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setPasswordFor(member)}>
                          <KeyRound className="size-4" />
                          Senha
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => toggleActive(member)}>
                          {member.active ? <Ban className="size-4" /> : <CheckCircle2 className="size-4" />}
                          {member.active ? "Bloquear" : "Liberar"}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8 text-red-600 hover:text-red-700"
                          aria-label={`Remover ${member.name}`}
                          title="Remover o acesso"
                          onClick={() => confirmRemove(member)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {creating ? (
        <CreateStaffDialog
          open
          kind={creating}
          onClose={() => setCreating(null)}
          store={store.data}
          defaultBranchId={profile?.branch_id ?? null}
        />
      ) : null}
      {editing ? <EditStaffDialog member={editing} onClose={() => setEditing(null)} /> : null}
      {passwordFor ? <PasswordDialog member={passwordFor} onClose={() => setPasswordFor(null)} /> : null}
    </div>
  )
}
