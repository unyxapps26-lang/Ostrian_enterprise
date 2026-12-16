import { useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, ImagePlus, Palette, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { removeProductImage, uploadMenuBrandImage } from "@/services/productImages"
import { cn } from "@/lib/utils"
import { getPublicMenu, saveMenuBranding, type MenuBranding } from "@/services/tablesApi"

import { MENU_THEMES, menuTheme } from "./menuThemes"

const EMPTY: MenuBranding = { logo: null, cover: null, tagline: null, theme: null }

/** Logo, foto de capa e frase da casa, mostrados no topo do cardápio do cliente. */
export function MenuBrandingSection({ orgId, store }: { orgId: string; store: string }) {
  const queryClient = useQueryClient()
  const current = useQuery({
    queryKey: ["menu-branding", orgId],
    queryFn: async () => {
      const menu = await getPublicMenu(orgId, null)
      return {
        logo: menu?.logo ?? null,
        cover: menu?.cover ?? null,
        tagline: menu?.tagline ?? null,
        theme: menu?.theme ?? null,
      } satisfies MenuBranding
    },
    staleTime: 60_000,
  })
  // Rascunho só existe depois que a pessoa mexe; antes vale o que está salvo.
  const [edited, setDraft] = useState<MenuBranding | null>(null)
  const draft = edited ?? current.data ?? EMPTY
  const [uploading, setUploading] = useState<"logo" | "cover" | null>(null)

  const save = useMutation({
    mutationFn: async (next: MenuBranding) => {
      await saveMenuBranding(next)
      return next
    },
    onSuccess: (next) => {
      const old = current.data
      // Foto trocada ou removida: apaga a antiga do bucket (erro aqui não importa).
      if (old?.logo && old.logo !== next.logo) void removeProductImage(old.logo)
      if (old?.cover && old.cover !== next.cover) void removeProductImage(old.cover)
      queryClient.setQueryData(["menu-branding", orgId], next)
      setDraft(null)
      void queryClient.invalidateQueries({ queryKey: ["public-menu", orgId] })
      toast.success("Cardápio atualizado.")
    },
    onError: (error: Error) => toast.error(error.message),
  })

  async function pick(kind: "logo" | "cover", file: File | undefined) {
    if (!file) return
    setUploading(kind)
    try {
      const url = await uploadMenuBrandImage(orgId, kind, file)
      const next = { ...draft, [kind]: url }
      setDraft(next)
      save.mutate(next)
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setUploading(null)
    }
  }

  const busy = save.isPending || uploading !== null
  const taglineChanged = (draft.tagline ?? "") !== (current.data?.tagline ?? "")
  const theme = menuTheme(draft.theme)

  return (
    <section className="space-y-3 rounded-lg border p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Palette className="size-4" />
        Identidade da casa
      </h3>

      {/* Prévia do topo do cardápio */}
      <div
        className="relative overflow-hidden rounded-lg text-white"
        style={{ backgroundImage: `linear-gradient(135deg, ${theme.hero[0]}, ${theme.hero[1]} 55%, ${theme.hero[2]})` }}
      >
        {draft.cover ? <img src={draft.cover} alt="" className="absolute inset-0 size-full object-cover" /> : null}
        <div className={cn("absolute inset-0", draft.cover ? "bg-gradient-to-t from-black/75 via-black/35 to-black/10" : "bg-gradient-to-t from-black/30 to-transparent")} />
        <div className="relative flex items-end gap-3 p-3 pt-10">
          <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white text-xl font-black text-stone-800 shadow ring-2 ring-white">
            {draft.logo ? <img src={draft.logo} alt="Logo" className="size-full object-contain" /> : store.trim().charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold leading-tight">{store}</p>
            {draft.tagline ? <p className="truncate text-xs text-white/80">{draft.tagline}</p> : null}
          </div>
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">Cores do cardápio: {theme.label}</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cores do cardápio">
          {MENU_THEMES.map((t) => {
            const selected = t.id === theme.id
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={t.label}
                title={t.label}
                disabled={busy}
                onClick={() => {
                  const next = { ...draft, theme: t.id }
                  setDraft(next)
                  save.mutate(next)
                }}
                className={cn(
                  "relative flex size-9 items-center justify-center rounded-full ring-offset-2 ring-offset-background transition hover:scale-110 disabled:opacity-60",
                  selected ? "ring-2 ring-foreground" : "ring-1 ring-border"
                )}
                style={{ backgroundImage: `linear-gradient(135deg, ${t.hero[1]} 50%, ${t.accent} 50%)` }}
              >
                {selected ? <Check className="size-4 text-white drop-shadow" /> : null}
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <ImageField
          label="Logo"
          hint="Quadrado, PNG com fundo transparente fica melhor."
          value={draft.logo}
          loading={uploading === "logo"}
          disabled={busy}
          onPick={(file) => void pick("logo", file)}
          onRemove={() => {
            const next = { ...draft, logo: null }
            setDraft(next)
            save.mutate(next)
          }}
        />
        <ImageField
          label="Foto de capa"
          hint="Horizontal: fachada, salão ou um prato da casa."
          value={draft.cover}
          loading={uploading === "cover"}
          disabled={busy}
          onPick={(file) => void pick("cover", file)}
          onRemove={() => {
            const next = { ...draft, cover: null }
            setDraft(next)
            save.mutate(next)
          }}
        />
      </div>

      <div className="flex gap-2">
        <Input
          aria-label="Frase da casa"
          placeholder="Frase da casa (ex.: Pizza no forno a lenha desde 1998)"
          maxLength={120}
          value={draft.tagline ?? ""}
          onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
        />
        <Button type="button" variant="outline" disabled={busy || !taglineChanged} onClick={() => save.mutate(draft)}>
          Salvar
        </Button>
      </div>
      {current.isError ? <p className="text-xs text-red-600">{(current.error as Error).message}</p> : null}
    </section>
  )
}

function ImageField({
  label,
  hint,
  value,
  loading,
  disabled,
  onPick,
  onRemove,
}: {
  label: string
  hint: string
  value: string | null
  loading: boolean
  disabled: boolean
  onPick: (file: File | undefined) => void
  onRemove: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="flex items-center gap-2 rounded-md border p-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          onPick(e.target.files?.[0])
          e.target.value = ""
        }}
      />
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
        <ImagePlus className="size-4" />
        {loading ? "Enviando..." : value ? "Trocar" : "Enviar"}
      </Button>
      {value ? (
        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover ${label.toLowerCase()}`} disabled={disabled} onClick={onRemove}>
          <Trash2 className="size-4" />
        </Button>
      ) : null}
    </div>
  )
}
