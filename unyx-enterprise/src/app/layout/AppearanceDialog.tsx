import type { ReactNode } from "react"
import { Check, Monitor, Moon, Palette, RotateCcw, Sun } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import {
  ACCENTS,
  APPEARANCE_PRESETS,
  DEFAULT_APPEARANCE,
  accentColor,
  sameAppearance,
  type Appearance,
} from "@/app/providers/appearance"
import { useTheme, type ThemePreference } from "@/app/providers/theme-context"

const MODES: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
  { value: "system", label: "Igual ao aparelho", icon: Monitor },
]

/** Cores e detalhes do app, escolhidos por quem usa (salvo neste aparelho). */
export function AppearanceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { preference, setTheme, appearance, setAppearance } = useTheme()
  const set = <K extends keyof Appearance>(key: K, value: Appearance[K]) => setAppearance({ ...appearance, [key]: value })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Palette className="size-5" />
            Aparência
          </DialogTitle>
          <DialogDescription>Deixe o app com a cara da sua casa. Muda na hora e fica salvo neste aparelho.</DialogDescription>
        </DialogHeader>

        <Group title="Temas prontos">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {APPEARANCE_PRESETS.map((preset) => {
              // Tema pronto mexe só em cores e cantos: texto e bordas ficam como a pessoa deixou.
              const mine = { textSize: appearance.textSize, border: appearance.border, motion: appearance.motion }
              const selected = sameAppearance(appearance, { ...preset.value, ...mine })
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  title={preset.description}
                  onClick={() => setAppearance({ ...preset.value, ...mine })}
                  className={cn(
                    "group overflow-hidden rounded-xl border text-left transition hover:-translate-y-0.5 hover:shadow-md",
                    selected ? "border-primary ring-2 ring-primary" : "border-border"
                  )}
                >
                  <PresetPreview value={preset.value} />
                  <span className="flex items-center gap-1 px-2 py-1.5 text-xs font-semibold">
                    {selected ? <Check className="size-3.5 text-primary" /> : null}
                    {preset.label}
                  </span>
                </button>
              )
            })}
          </div>
        </Group>

        <Group title="Modo">
          <Segmented
            value={preference}
            onChange={setTheme}
            options={MODES.map((m) => ({
              value: m.value,
              label: (
                <>
                  <m.icon className="size-4" />
                  {m.label}
                </>
              ),
            }))}
          />
        </Group>

        <Group title={`Cor principal · ${accentColor(appearance.accent).label}`}>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cor principal">
            {ACCENTS.map((a) => {
              const selected = a.id === appearance.accent
              return (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={a.label}
                  title={a.label}
                  onClick={() => set("accent", a.id)}
                  className={cn(
                    "flex size-9 items-center justify-center rounded-full ring-offset-2 ring-offset-background transition hover:scale-110",
                    selected ? "ring-2 ring-foreground" : "ring-1 ring-black/10"
                  )}
                  style={{ backgroundColor: a.light }}
                >
                  {selected ? <Check className="size-4" style={{ color: a.lightInk }} /> : null}
                </button>
              )
            })}
          </div>
        </Group>

        <div className="grid gap-4 sm:grid-cols-2">
          <Group title="Barra do topo">
            <Segmented
              value={appearance.header}
              onChange={(v) => set("header", v)}
              options={[
                { value: "light", label: "Clara" },
                { value: "color", label: "Colorida" },
                { value: "dark", label: "Escura" },
              ]}
            />
          </Group>
          <Group title="Fundo">
            <Segmented
              value={appearance.background}
              onChange={(v) => set("background", v)}
              options={[
                { value: "plain", label: "Neutro" },
                { value: "tint", label: "Na cor" },
                { value: "pattern", label: "Com textura" },
              ]}
            />
          </Group>
          <Group title="Cantos">
            <Segmented
              value={appearance.radius}
              onChange={(v) => set("radius", v)}
              options={[
                { value: "square", label: "Retos" },
                { value: "default", label: "Padrão" },
                { value: "round", label: "Redondos" },
              ]}
            />
          </Group>
          <Group title="Bordas dos cards">
            <Segmented
              value={appearance.border}
              onChange={(v) => set("border", v)}
              options={[
                { value: "soft", label: "Suaves" },
                { value: "medium", label: "Visíveis" },
                { value: "strong", label: "Fortes" },
              ]}
            />
          </Group>
          <Group title="Animações">
            <Segmented
              value={appearance.motion}
              onChange={(v) => set("motion", v)}
              options={[
                { value: "off", label: "Desligadas" },
                { value: "subtle", label: "Sutis" },
                { value: "lively", label: "Vivas" },
              ]}
            />
          </Group>
          <Group title="Tamanho do texto">
            <Segmented
              value={appearance.textSize}
              onChange={(v) => set("textSize", v)}
              options={[
                { value: "compact", label: "Compacto" },
                { value: "normal", label: "Normal" },
                { value: "large", label: "Grande" },
              ]}
            />
          </Group>
        </div>

        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <p className="text-xs text-muted-foreground">Cada pessoa pode ter o seu visual em cada aparelho. Se o aparelho pede menos movimento, as animações ficam desligadas.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={sameAppearance(appearance, DEFAULT_APPEARANCE)}
            title={sameAppearance(appearance, DEFAULT_APPEARANCE) ? "Já está no visual padrão" : undefined}
            onClick={() => setAppearance(DEFAULT_APPEARANCE)}
          >
            <RotateCcw className="size-4" />
            Voltar ao padrão
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (value: T) => void
  options: Array<{ value: T; label: ReactNode }>
}) {
  return (
    <div className="flex rounded-lg bg-muted p-1" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition",
            value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Miniatura do tema: topo, fundo e um botão. */
function PresetPreview({ value }: { value: Appearance }) {
  const a = accentColor(value.accent)
  const header =
    value.header === "color"
      ? `linear-gradient(110deg, color-mix(in srgb, ${a.light} 82%, #000), ${a.light} 55%, color-mix(in srgb, ${a.light} 78%, #fff))`
      : value.header === "dark"
        ? `linear-gradient(110deg, #0b1020, color-mix(in srgb, ${a.light} 28%, #0f172a))`
        : "#ffffff"
  const bg = value.background === "plain" ? "#f7f8fc" : `color-mix(in srgb, ${a.light} 6%, #f7f8fc)`
  const radius = value.radius === "round" ? 8 : value.radius === "square" ? 2 : 5
  return (
    <span
      aria-hidden
      className="block h-20 border-b"
      style={{
        backgroundColor: bg,
        backgroundImage:
          value.background === "pattern" ? `radial-gradient(color-mix(in srgb, ${a.light} 25%, transparent) 1px, transparent 1.6px)` : undefined,
        backgroundSize: "8px 8px",
      }}
    >
      <span className="block h-4 border-b border-black/5" style={{ background: header }} />
      <span className="flex gap-1.5 p-2">
        <span className="h-9 flex-1 bg-white shadow-sm" style={{ borderRadius: radius }}>
          <span className="m-1.5 block h-1.5 w-2/3 rounded-full bg-slate-200" />
          <span className="mx-1.5 block h-3 w-8" style={{ backgroundColor: a.light, borderRadius: radius }} />
        </span>
        <span className="h-9 w-6 bg-white shadow-sm" style={{ borderRadius: radius }} />
      </span>
    </span>
  )
}
