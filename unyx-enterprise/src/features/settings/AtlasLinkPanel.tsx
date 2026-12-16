import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import type { FormEvent } from "react"
import { Bot, Copy, KeyRound, Link2, Send, Unlink } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatDateBR } from "@/lib/format"
import {
  askAtlas,
  createAtlasBridgeToken,
  getAtlasLinkStatus,
  revokeAtlasBridgeToken,
  setAtlasLinkKey,
  type AtlasTurn,
} from "@/services/atlasLinkApi"

import { Field, FormError, SectionCard } from "../erp/ui"

/** Configurações > Atlas: conecta o app Atlas nos dois sentidos e permite perguntar a ele. */
export function AtlasLinkPanel() {
  const statusQuery = useQuery({ queryKey: ["atlas-link-status"], queryFn: getAtlasLinkStatus, retry: false })
  const status = statusQuery.data ?? null
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? statusQuery.error?.message ?? null
  const [busy, setBusy] = useState(false)
  const [newToken, setNewToken] = useState<string | null>(null)
  const [atlasKey, setAtlasKeyText] = useState("")

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await statusQuery.refetch()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="Atlas lê e escreve no Ostrian"
        actions={
          status?.token_active ? <Badge variant="secondary">Conectado</Badge> : <Badge variant="outline">Desconectado</Badge>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Gere um código e cole no app Atlas (Configurações &gt; Unyx). O Atlas passa a consultar vendas, caixa, escala,
            presença, entregas, checklists, comunicados e notas, e pode criar comunicados e notas, resolver notas e mudar o
            status de entregas — sempre com o seu perfil e registrando no histórico de auditoria.
          </p>
          {status?.token_active ? (
            <p className="text-muted-foreground">
              Código criado em {status.token_created_at ? formatDateBR(status.token_created_at) : "—"}
              {status.token_last_used_at ? `, último uso em ${formatDateBR(status.token_last_used_at)}` : ", ainda não usado"}.
            </p>
          ) : null}
          {newToken ? (
            <div className="space-y-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <p className="font-medium">Copie agora: este código não aparece de novo.</p>
              <div className="flex gap-2">
                <Input readOnly value={newToken} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                <Button type="button" variant="outline" onClick={() => void navigator.clipboard?.writeText(newToken)}>
                  <Copy className="size-4" /> Copiar
                </Button>
              </div>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  setNewToken(await createAtlasBridgeToken())
                })
              }
            >
              <Link2 className="size-4" /> {status?.token_active ? "Gerar novo código" : "Gerar código"}
            </Button>
            {status?.token_active ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await revokeAtlasBridgeToken()
                    setNewToken(null)
                  })
                }
              >
                <Unlink className="size-4" /> Desconectar
              </Button>
            ) : null}
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Ostrian pergunta ao Atlas"
        actions={
          status?.atlas_key_set ? <Badge variant="secondary">Chave salva</Badge> : <Badge variant="outline">Sem chave</Badge>
        }
      >
        <form
          className="space-y-3 text-sm"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void run(async () => {
              await setAtlasLinkKey(atlasKey)
              setAtlasKeyText("")
            })
          }}
        >
          <p className="text-muted-foreground">
            No app Atlas, abra Configurações &gt; Unyx e toque em "Gerar chave para o Unyx". Cole a chave aqui.
          </p>
          <Field label="Chave do Atlas">
            <Input
              value={atlasKey}
              onChange={(e) => setAtlasKeyText(e.target.value)}
              placeholder="atlas_…"
              className="font-mono text-xs"
              autoComplete="off"
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !atlasKey.trim()}>
              <KeyRound className="size-4" /> Salvar chave
            </Button>
            {status?.atlas_key_set ? (
              <Button type="button" variant="outline" disabled={busy} onClick={() => run(() => setAtlasLinkKey(null))}>
                <Unlink className="size-4" /> Remover chave
              </Button>
            ) : null}
          </div>
        </form>
      </SectionCard>

      {status?.atlas_key_set ? <AskAtlasCard /> : null}
      <FormError message={error} />
    </div>
  )
}

function AskAtlasCard() {
  const [turns, setTurns] = useState<AtlasTurn[]>([])
  const [question, setQuestion] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(event: FormEvent) {
    event.preventDefault()
    const q = question.trim()
    if (!q || busy) return
    setBusy(true)
    setError(null)
    try {
      const answer = await askAtlas(q, turns)
      setTurns((current) => [...current, { role: "user", content: q }, { role: "assistant", content: answer }])
      setQuestion("")
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SectionCard title="Perguntar ao Atlas">
      <div className="space-y-3 text-sm">
        {turns.length === 0 ? (
          <p className="text-muted-foreground">
            O Atlas responde com o que ele sabe de você: tarefas, notas, memória, compras, finanças, lugares e pesquisa na web.
          </p>
        ) : (
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {turns.map((t, i) => (
              <div
                key={i}
                className={
                  t.role === "user"
                    ? "ml-auto w-fit max-w-[85%] rounded-lg bg-[color:var(--bg-surface)] px-3 py-2"
                    : "flex max-w-[95%] gap-2 rounded-lg border px-3 py-2"
                }
              >
                {t.role === "assistant" ? <Bot className="mt-0.5 size-4 shrink-0 text-cyan-600" /> : null}
                <span className="whitespace-pre-wrap">{t.content}</span>
              </div>
            ))}
          </div>
        )}
        <form className="flex gap-2" onSubmit={send}>
          <Input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ex.: o que tenho pendente esta semana?"
            disabled={busy}
          />
          <Button type="submit" disabled={busy || !question.trim()}>
            <Send className="size-4" /> {busy ? "Pensando…" : "Perguntar"}
          </Button>
        </form>
        <FormError message={error} />
      </div>
    </SectionCard>
  )
}
