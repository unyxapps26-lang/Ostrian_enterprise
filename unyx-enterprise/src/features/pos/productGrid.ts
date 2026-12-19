// Grade de produto (tamanho × cor): leitura da grade, montagem da tabela e listas prontas de tamanhos.

import type { Product, ProductVariant } from "@/types/domain"

export const SIZE_PRESETS: Array<{ label: string; sizes: string[] }> = [
  { label: "P ao GG", sizes: ["P", "M", "G", "GG"] },
  { label: "PP ao XGG", sizes: ["PP", "P", "M", "G", "GG", "XG", "XGG"] },
  { label: "Numeração 34–46", sizes: ["34", "36", "38", "40", "42", "44", "46"] },
  { label: "Calçado 33–44", sizes: ["33", "34", "35", "36", "37", "38", "39", "40", "41", "42", "43", "44"] },
  { label: "Infantil 1–16", sizes: ["1", "2", "3", "4", "6", "8", "10", "12", "14", "16"] },
  { label: "Tamanho único", sizes: ["Único"] },
]

export const COLOR_PRESETS = ["Preto", "Branco", "Azul", "Vermelho", "Cinza", "Bege", "Verde", "Rosa", "Marrom", "Amarelo"]

export const MAX_GRID_CELLS = 400

export function hasGrid(product: Pick<Product, "grid_sizes" | "grid_colors"> | null | undefined) {
  return Boolean(product && ((product.grid_sizes?.length ?? 0) > 0 || (product.grid_colors?.length ?? 0) > 0))
}

/** "P, M; G  GG" → ["P","M","G","GG"]: aceita vírgula, ponto e vírgula ou quebra de linha; tira repetidos. */
export function parseGridList(text: string) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/[,;\n]+/)) {
    const value = raw.trim().replace(/\s+/g, " ")
    if (!value || seen.has(value.toLowerCase())) continue
    seen.add(value.toLowerCase())
    out.push(value)
  }
  return out
}

/** Junta listas sem repetir (ignora maiúsculas): para somar tamanhos/cores de um atalho aos já digitados. */
export function mergeGridList(current: string[], extra: string[]) {
  return parseGridList([...current, ...extra].join(","))
}

export function gridCellCount(sizes: string[], colors: string[]) {
  return Math.max(1, sizes.length) * Math.max(1, colors.length)
}

export interface GridMatrix {
  /** Colunas (tamanhos). Sem tamanho: uma coluna "" */
  sizes: string[]
  /** Linhas (cores). Sem cor: uma linha "" */
  colors: string[]
  cell: (size: string, color: string) => ProductVariant | undefined
  /** Combinações fora da grade atual que ainda têm saldo (precisam ser zeradas). */
  leftovers: ProductVariant[]
  total: number
}

const key = (size: string | null | undefined, color: string | null | undefined) => `${(size ?? "").toLowerCase()}|${(color ?? "").toLowerCase()}`

export function buildGridMatrix(product: Pick<Product, "id" | "grid_sizes" | "grid_colors">, variants: ProductVariant[]): GridMatrix {
  const sizes = product.grid_sizes?.length ? product.grid_sizes : [""]
  const colors = product.grid_colors?.length ? product.grid_colors : [""]
  const mine = variants.filter((v) => v.product_id === product.id && (v.size != null || v.color != null))
  const byKey = new Map(mine.map((v) => [key(v.size, v.color), v]))
  const inGrid = new Set<string>()
  for (const s of sizes) for (const c of colors) inGrid.add(key(s || null, c || null))
  return {
    sizes,
    colors,
    cell: (size, color) => byKey.get(key(size || null, color || null)),
    leftovers: mine.filter((v) => !inGrid.has(key(v.size, v.color)) && Number(v.stock_quantity) !== 0),
    total: mine.reduce((sum, v) => sum + Number(v.stock_quantity || 0), 0),
  }
}
