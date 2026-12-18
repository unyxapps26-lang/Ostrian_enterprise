// Endereços públicos do cardápio digital (abrem sem login).

function appBase() {
  return `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}`
}

/** Cardápio da casa; query = "filial=..." ou "mesa=...". */
export function publicMenuUrl(orgId: string, query = "") {
  return `${appBase()}/cardapio/${orgId}${query ? `?${query}` : ""}`
}

/** Link que o cliente usa para acompanhar o pedido de casa (vai nas mensagens de WhatsApp). */
export function homeTrackUrl(orgId: string, orderId: string) {
  return publicMenuUrl(orgId, `pedido=${orderId}`)
}
