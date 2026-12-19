// Foto do produto no catálogo: clique na miniatura para pôr ou trocar a foto. Mesmo bucket das fotos
// do cardápio do restaurante (product-images, pasta da empresa). Produto ainda não salvo: guarda o
// arquivo (onPendingFile) e quem chama envia depois de criar o produto.
import { useEffect, useRef, useState } from "react"
import { ImagePlus, X } from "lucide-react"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import { useUpdateProduct } from "@/hooks/useUnyxData"
import { cn } from "@/lib/utils"
import { removeProductImage, uploadProductImage } from "@/services/productImages"

type Props = {
  productId: string | null
  productName: string
  imageUrl: string | null | undefined
  size?: "sm" | "lg"
  onChanged?: (url: string | null) => void
  onPendingFile?: (file: File | null) => void
}

export function ProductPhotoButton({ productId, productName, imageUrl, size = "sm", onChanged, onPendingFile }: Props) {
  const { profile } = useAuth()
  const updateProduct = useUpdateProduct()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const shown = preview ?? imageUrl ?? null

  async function onFile(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = ""
    if (!file) return
    if (!productId) {
      if (!file.type.startsWith("image/")) {
        toast.error("Escolha uma imagem (JPG, PNG ou WebP).")
        return
      }
      setPreview(URL.createObjectURL(file))
      onPendingFile?.(file)
      return
    }
    if (!profile) return
    setBusy(true)
    try {
      const url = await uploadProductImage(profile.organization_id, productId, file)
      await updateProduct.mutateAsync({ productId, values: { image_url: url } })
      await removeProductImage(imageUrl).catch(() => undefined)
      onChanged?.(url)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!productId) {
      setPreview(null)
      onPendingFile?.(null)
      return
    }
    setBusy(true)
    try {
      await updateProduct.mutateAsync({ productId, values: { image_url: null } })
      await removeProductImage(imageUrl).catch(() => undefined)
      onChanged?.(null)
    } finally {
      setBusy(false)
    }
  }

  const box = size === "lg" ? "size-24" : "size-12"
  return (
    <div className={cn("group relative shrink-0", box)}>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        title={shown ? "Trocar foto" : "Adicionar foto"}
        aria-label={shown ? `Trocar foto de ${productName}` : `Adicionar foto de ${productName}`}
        className="flex size-full items-center justify-center overflow-hidden rounded-lg border bg-white text-muted-foreground hover:border-primary dark:bg-muted/40"
      >
        {busy ? (
          <span className="text-[10px]">Enviando...</span>
        ) : shown ? (
          <img src={shown} alt="" className="size-full object-contain" loading="lazy" />
        ) : (
          <span className="flex flex-col items-center gap-0.5 text-[10px] leading-tight">
            <ImagePlus className={size === "lg" ? "size-6" : "size-4"} />
            {size === "lg" ? "Adicionar foto" : null}
          </span>
        )}
      </button>
      {shown && !busy ? (
        <button
          type="button"
          onClick={() => void remove()}
          aria-label={`Tirar foto de ${productName}`}
          title="Tirar foto"
          className="absolute -right-1.5 -top-1.5 hidden size-5 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm hover:text-red-600 group-hover:flex group-focus-within:flex"
        >
          <X className="size-3" />
        </button>
      ) : null}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => void onFile(event.target.files?.[0])}
      />
    </div>
  )
}
