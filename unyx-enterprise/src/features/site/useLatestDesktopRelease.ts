import { useEffect, useState } from "react"

import { DESKTOP_RELEASES_REPO } from "@/lib/brand"

/** Página das versões no GitHub: destino do botão enquanto a consulta não volta. */
export const DESKTOP_RELEASES_PAGE = `https://github.com/${DESKTOP_RELEASES_REPO}/releases/latest`

export type DesktopRelease =
  | { status: "loading"; url: string }
  | { status: "ready"; url: string; version: string; sizeMb: number | null; publishedAt: string | null }
  // Ainda não há instalador publicado: o botão some e a página explica.
  | { status: "missing" }
  // Falha de rede ou limite da API do GitHub: o botão leva à página das versões.
  | { status: "error"; url: string }

type GithubAsset = { name: string; browser_download_url: string; size: number }
type GithubRelease = { tag_name: string; published_at: string | null; assets: GithubAsset[] }

/**
 * O instalador (.exe, ~100 MB) não cabe no repositório: ele fica anexado a uma versão
 * (Release) do GitHub. A página procura o .exe da versão mais recente.
 */
export function useLatestDesktopRelease(): DesktopRelease {
  const [release, setRelease] = useState<DesktopRelease>({ status: "loading", url: DESKTOP_RELEASES_PAGE })

  useEffect(() => {
    const controller = new AbortController()
    fetch(`https://api.github.com/repos/${DESKTOP_RELEASES_REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 404) return setRelease({ status: "missing" })
        if (!response.ok) throw new Error(`GitHub ${response.status}`)
        const data = (await response.json()) as GithubRelease
        const exe = data.assets.find((asset) => asset.name.toLowerCase().endsWith(".exe"))
        if (!exe) return setRelease({ status: "missing" })
        setRelease({
          status: "ready",
          url: exe.browser_download_url,
          version: data.tag_name.replace(/^v/i, ""),
          sizeMb: exe.size ? Math.round(exe.size / 1024 / 1024) : null,
          publishedAt: data.published_at,
        })
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return
        setRelease({ status: "error", url: DESKTOP_RELEASES_PAGE })
      })
    return () => controller.abort()
  }, [])

  return release
}
