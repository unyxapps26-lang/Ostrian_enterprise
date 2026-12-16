// Foto do prato (bucket público product-images, pasta da empresa). A imagem é reduzida
// no aparelho antes de subir: 800 px no lado maior, JPEG, para o cardápio carregar rápido.

import { supabase } from "@/lib/supabase"

const BUCKET = "product-images"
const MAX_SIDE = 800

async function shrink(file: File, maxSide = MAX_SIDE, type: "image/jpeg" | "image/png" = "image/jpeg"): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Não foi possível ler a imagem."))), type, 0.82)
  )
}

export async function uploadProductImage(organizationId: string, productId: string, file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Escolha uma imagem (JPG, PNG ou WebP).")
  if (file.size > 15 * 1024 * 1024) throw new Error("Imagem muito grande (máximo 15 MB).")
  const blob = await shrink(file)
  const path = `${organizationId}/${productId}-${Date.now().toString(36)}.jpg`
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false })
  if (error) {
    if (error.message.toLowerCase().includes("bucket not found")) {
      throw new Error("Fotos ainda não liberadas: rode o script restaurant_menu_and_bills.sql no Supabase.")
    }
    throw new Error(`Falha ao enviar a foto: ${error.message}`)
  }
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

/**
 * Logo (PNG, mantém o fundo transparente, 512 px) ou capa (JPEG, 1600 px) do cardápio digital.
 * Mesmo bucket e pasta da empresa das fotos dos pratos.
 */
export async function uploadMenuBrandImage(organizationId: string, kind: "logo" | "cover", file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Escolha uma imagem (JPG, PNG ou WebP).")
  if (file.size > 15 * 1024 * 1024) throw new Error("Imagem muito grande (máximo 15 MB).")
  const png = kind === "logo"
  const blob = await shrink(file, png ? 512 : 1600, png ? "image/png" : "image/jpeg")
  const path = `${organizationId}/menu-${kind}-${Date.now().toString(36)}.${png ? "png" : "jpg"}`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: png ? "image/png" : "image/jpeg", upsert: false })
  if (error) throw new Error(`Falha ao enviar a imagem: ${error.message}`)
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

/** Apaga a foto antiga (só as deste bucket); erro aqui não impede trocar a foto. */
export async function removeProductImage(url: string | null | undefined) {
  const marker = `/object/public/${BUCKET}/`
  const at = url?.indexOf(marker) ?? -1
  if (!url || at < 0) return
  await supabase.storage.from(BUCKET).remove([decodeURIComponent(url.slice(at + marker.length))])
}
