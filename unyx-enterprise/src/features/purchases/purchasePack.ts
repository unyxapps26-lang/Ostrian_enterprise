// Compra em embalagem: o pedido fica sempre na unidade do produto (estoque e custo).
// 2 caixas de 12 a R$ 30,00 = 24 un a R$ 2,5000.

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places

/** Quantas unidades vêm em cada embalagem comprada; 1 = comprado na unidade do produto. */
export function packUnits(per: string) {
  const value = Number(per.trim().replace(",", "."))
  return Number.isFinite(value) && value > 0 ? value : NaN
}

/** Converte quantidade e custo da embalagem para a unidade do produto. */
export function toProductUnit(quantity: number, cost: number, per: number) {
  if (!(per > 0) || per === 1) return { quantity, unitCost: cost }
  return { quantity: round(quantity * per, 3), unitCost: round(cost / per, 4) }
}
