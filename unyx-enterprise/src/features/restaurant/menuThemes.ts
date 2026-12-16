// Temas do cardápio digital: cada casa escolhe o que combina com ela (pizzaria, hamburgueria...).
// Viram variáveis CSS (--m-*) no topo da página; os componentes usam bg-[var(--m-accent)] etc.

import type { CSSProperties } from "react"

export interface MenuTheme {
  id: string
  label: string
  /** Cor principal: botões, seção ativa, adicionar. */
  accent: string
  /** Texto em cima da cor principal. */
  ink: string
  /** Fundo claro da cor (seções, sem foto). */
  soft: string
  /** Preço e destaques em texto. */
  price: string
  /** Selo da mesa e contadores. */
  highlight: string
  highlightInk: string
  /** Degradê do topo. */
  hero: [string, string, string]
  /** Fundo da página. */
  page: string
}

export const MENU_THEMES: MenuTheme[] = [
  {
    id: "brasa",
    label: "Brasa (pizzaria, cantina)",
    accent: "#d23a1d",
    ink: "#ffffff",
    soft: "#fde9e2",
    price: "#c0321a",
    highlight: "#ffc93c",
    highlightInk: "#3b1a00",
    hero: ["#5c1206", "#b3260e", "#f0702d"],
    page: "#fff7f0",
  },
  {
    id: "burger",
    label: "Mostarda (hamburgueria, lanches)",
    accent: "#f2a900",
    ink: "#1c1917",
    soft: "#fff2c7",
    price: "#b45309",
    highlight: "#ef4444",
    highlightInk: "#ffffff",
    hero: ["#171310", "#3d2a10", "#b8620c"],
    page: "#fffaf0",
  },
  {
    id: "oceano",
    label: "Oceano (japonês, frutos do mar)",
    accent: "#0e7490",
    ink: "#ffffff",
    soft: "#dcf3f6",
    price: "#0e7490",
    highlight: "#f97362",
    highlightInk: "#ffffff",
    hero: ["#062a40", "#0b5c75", "#16a6a8"],
    page: "#f2fafb",
  },
  {
    id: "horta",
    label: "Horta (saudável, saladas, açaí)",
    accent: "#3f8f2f",
    ink: "#ffffff",
    soft: "#e6f4dc",
    price: "#2f7a24",
    highlight: "#facc15",
    highlightInk: "#1f2d0b",
    hero: ["#17330f", "#2d6a20", "#86b94b"],
    page: "#f6fbf0",
  },
  {
    id: "cafe",
    label: "Café (cafeteria, padaria, doceria)",
    accent: "#8b5a2b",
    ink: "#ffffff",
    soft: "#f4e8da",
    price: "#7c4a1e",
    highlight: "#f4c27a",
    highlightInk: "#3a2210",
    hero: ["#25160c", "#5a381c", "#b07d46"],
    page: "#fbf6f0",
  },
  {
    id: "vinho",
    label: "Vinho (bistrô, bar, adega)",
    accent: "#8e1b3f",
    ink: "#ffffff",
    soft: "#f7e3ea",
    price: "#8e1b3f",
    highlight: "#f5c26b",
    highlightInk: "#3b1020",
    hero: ["#22070f", "#5c0f27", "#a8325a"],
    page: "#fcf5f7",
  },
  {
    id: "tropical",
    label: "Tropical (sucos, drinks, praia)",
    accent: "#e23d86",
    ink: "#ffffff",
    soft: "#fde4f0",
    price: "#cc2f74",
    highlight: "#ffd84d",
    highlightInk: "#3b1030",
    hero: ["#4c1666", "#c22d79", "#f88c3c"],
    page: "#fff6f4",
  },
]

export const DEFAULT_MENU_THEME = MENU_THEMES[0]

export function menuTheme(id: string | null | undefined) {
  return MENU_THEMES.find((t) => t.id === id) ?? DEFAULT_MENU_THEME
}

export function menuThemeStyle(theme: MenuTheme): CSSProperties {
  return {
    "--m-accent": theme.accent,
    "--m-ink": theme.ink,
    "--m-soft": theme.soft,
    "--m-price": theme.price,
    "--m-hl": theme.highlight,
    "--m-hl-ink": theme.highlightInk,
    "--m-hero-1": theme.hero[0],
    "--m-hero-2": theme.hero[1],
    "--m-hero-3": theme.hero[2],
    "--m-page": theme.page,
  } as CSSProperties
}

/** Emoji da seção pelo nome (dá cara ao cardápio sem a casa precisar configurar nada). */
const SECTION_EMOJI: Array<[RegExp, string]> = [
  [/pizza/, "🍕"],
  [/esfih|esfirr/, "🫓"],
  [/hamb|burg|lanche|sanduic|beirut/, "🍔"],
  [/hot ?dog|cachorro/, "🌭"],
  [/porc|petisc|aperitiv|entrad|batata|frita/, "🍟"],
  [/sushi|japon|temaki|sashimi|combinad|oriental/, "🍣"],
  [/massa|macarr|lasanh|nhoq|risot/, "🍝"],
  [/salad|saudav|fit|veg/, "🥗"],
  [/carne|churras|grelh|espeto|picanh/, "🥩"],
  [/frango|galet/, "🍗"],
  [/peix|frutos do mar|camar/, "🐟"],
  [/sopa|caldo/, "🍲"],
  [/prato|executiv|almoc|jantar|refeic|marmit/, "🍽️"],
  [/acai|açai/, "🫐"],
  [/sorvet|gelad/, "🍨"],
  [/sobremes|doce|bolo|torta|confeit/, "🍰"],
  [/cafe|cappu|expresso|espresso/, "☕"],
  [/padar|pao|paes|salgad/, "🥐"],
  [/cervej|chope|chopp/, "🍺"],
  [/vinho/, "🍷"],
  [/drink|coquet|caipi|dose|destil/, "🍹"],
  [/suco|vitamin|smooth/, "🧃"],
  [/bebid|refri|agua/, "🥤"],
  [/combo|promo|oferta/, "🔥"],
  [/infantil|kids|crianc/, "🧸"],
  [/adicion|extra|molho/, "➕"],
]

export function sectionEmoji(name: string) {
  const key = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  return SECTION_EMOJI.find(([re]) => re.test(key))?.[1] ?? "🍴"
}
