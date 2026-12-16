// Aparência do app escolhida pelo usuário (cor, topo, fundo, cantos, tamanho do texto).
// Vira atributos data-* e variáveis CSS no <html>; as regras ficam em styles/appearance.css,
// por cima dos tokens de styles/theme.css. Fica salvo neste aparelho (localStorage).

export type AccentId =
  | "indigo"
  | "azul"
  | "oceano"
  | "esmeralda"
  | "horta"
  | "mostarda"
  | "brasa"
  | "vermelho"
  | "tropical"
  | "roxo"
  | "vinho"
  | "cafe"
  | "grafite"
export type HeaderStyle = "light" | "color" | "dark"
export type BackgroundStyle = "plain" | "tint" | "pattern"
export type RadiusStyle = "square" | "default" | "round"
export type TextSize = "compact" | "normal" | "large"
export type BorderStyle = "soft" | "medium" | "strong"
export type MotionStyle = "off" | "subtle" | "lively"

export interface Appearance {
  accent: AccentId
  header: HeaderStyle
  background: BackgroundStyle
  radius: RadiusStyle
  textSize: TextSize
  /** Contorno de cards, tabelas e campos. */
  border: BorderStyle
  /** Animações (respeita "reduzir movimento" do aparelho). */
  motion: MotionStyle
}

export interface AccentColor {
  id: AccentId
  label: string
  /** Cor no modo claro (botões, item ativo). */
  light: string
  /** Texto em cima da cor no modo claro. */
  lightInk: string
  /** Cor no modo escuro (mais clara, para contrastar com o fundo). */
  dark: string
}

export const ACCENTS: AccentColor[] = [
  { id: "indigo", label: "Índigo", light: "#4f46e5", lightInk: "#ffffff", dark: "#a5b4fc" },
  { id: "azul", label: "Azul", light: "#2563eb", lightInk: "#ffffff", dark: "#93c5fd" },
  { id: "oceano", label: "Oceano", light: "#0e7490", lightInk: "#ffffff", dark: "#67e8f9" },
  { id: "esmeralda", label: "Esmeralda", light: "#059669", lightInk: "#ffffff", dark: "#6ee7b7" },
  { id: "horta", label: "Horta", light: "#3f8f2f", lightInk: "#ffffff", dark: "#a3e08a" },
  { id: "mostarda", label: "Mostarda", light: "#e0a000", lightInk: "#1c1917", dark: "#fcd34d" },
  { id: "brasa", label: "Brasa", light: "#d23a1d", lightInk: "#ffffff", dark: "#fda48a" },
  { id: "vermelho", label: "Vermelho", light: "#dc2626", lightInk: "#ffffff", dark: "#fca5a5" },
  { id: "tropical", label: "Tropical", light: "#db2777", lightInk: "#ffffff", dark: "#f9a8d4" },
  { id: "roxo", label: "Roxo", light: "#7c3aed", lightInk: "#ffffff", dark: "#c4b5fd" },
  { id: "vinho", label: "Vinho", light: "#8e1b3f", lightInk: "#ffffff", dark: "#f0a3bb" },
  { id: "cafe", label: "Café", light: "#8b5a2b", lightInk: "#ffffff", dark: "#e0b88a" },
  { id: "grafite", label: "Grafite", light: "#334155", lightInk: "#ffffff", dark: "#cbd5e1" },
]

export const DEFAULT_APPEARANCE: Appearance = {
  accent: "indigo",
  header: "light",
  background: "plain",
  radius: "default",
  textSize: "normal",
  border: "medium",
  motion: "subtle",
}

/** Combinações prontas (mesmas famílias de cor dos temas do cardápio digital). */
export const APPEARANCE_PRESETS: Array<{ id: string; label: string; description: string; value: Appearance }> = [
  { id: "classico", label: "Clássico", description: "O visual padrão, limpo e neutro.", value: DEFAULT_APPEARANCE },
  {
    id: "brasa",
    label: "Brasa",
    description: "Vermelho e laranja, quente como forno a lenha.",
    value: { ...DEFAULT_APPEARANCE, accent: "brasa", header: "color", background: "tint" },
  },
  {
    id: "mostarda",
    label: "Mostarda",
    description: "Amarelo com topo escuro, cara de hamburgueria.",
    value: { ...DEFAULT_APPEARANCE, accent: "mostarda", header: "dark", background: "tint" },
  },
  {
    id: "oceano",
    label: "Oceano",
    description: "Azul-petróleo calmo e com textura.",
    value: { ...DEFAULT_APPEARANCE, accent: "oceano", header: "color", background: "pattern" },
  },
  {
    id: "horta",
    label: "Horta",
    description: "Verde fresco, leve e arredondado.",
    value: { ...DEFAULT_APPEARANCE, accent: "horta", header: "color", background: "tint", radius: "round" },
  },
  {
    id: "cafe",
    label: "Café",
    description: "Marrom acolhedor de cafeteria.",
    value: { ...DEFAULT_APPEARANCE, accent: "cafe", header: "color", background: "pattern" },
  },
  {
    id: "vinho",
    label: "Vinho",
    description: "Bordô elegante com topo escuro.",
    value: { ...DEFAULT_APPEARANCE, accent: "vinho", header: "dark", background: "tint" },
  },
  {
    id: "tropical",
    label: "Tropical",
    description: "Rosa vibrante, alegre e arredondado.",
    value: { ...DEFAULT_APPEARANCE, accent: "tropical", header: "color", background: "pattern", radius: "round" },
  },
]

const STORAGE_KEY = "unyx.appearance"

const OPTIONS = {
  accent: ACCENTS.map((a) => a.id),
  header: ["light", "color", "dark"],
  background: ["plain", "tint", "pattern"],
  radius: ["square", "default", "round"],
  textSize: ["compact", "normal", "large"],
  border: ["soft", "medium", "strong"],
  motion: ["off", "subtle", "lively"],
} as const

/** Lê o que foi salvo, ignorando valores que não existem mais. */
export function loadAppearance(): Appearance {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown>
    const result = { ...DEFAULT_APPEARANCE }
    for (const key of Object.keys(OPTIONS) as Array<keyof Appearance>) {
      const value = raw[key]
      if (typeof value === "string" && (OPTIONS[key] as readonly string[]).includes(value)) {
        ;(result as Record<string, string>)[key] = value
      }
    }
    return result
  } catch {
    return { ...DEFAULT_APPEARANCE }
  }
}

export function saveAppearance(value: Appearance) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    // Sem armazenamento (aba anônima): vale só nesta sessão.
  }
}

export function accentColor(id: AccentId) {
  return ACCENTS.find((a) => a.id === id) ?? ACCENTS[0]
}

export function sameAppearance(a: Appearance, b: Appearance) {
  return (Object.keys(OPTIONS) as Array<keyof Appearance>).every((k) => a[k] === b[k])
}

/** Aplica no <html>: variáveis de cor + atributos que o appearance.css usa. */
export function applyAppearance(value: Appearance, root: HTMLElement = document.documentElement) {
  const accent = accentColor(value.accent)
  root.style.setProperty("--user-primary", accent.light)
  root.style.setProperty("--user-primary-ink", accent.lightInk)
  root.style.setProperty("--user-primary-dark", accent.dark)
  if (value.accent === DEFAULT_APPEARANCE.accent) delete root.dataset.accent
  else root.dataset.accent = value.accent
  root.dataset.header = value.header
  root.dataset.bg = value.background
  root.dataset.radius = value.radius
  root.dataset.textSize = value.textSize
  root.dataset.border = value.border
  root.dataset.motion = value.motion
}
