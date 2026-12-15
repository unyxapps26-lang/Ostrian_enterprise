import { useMemo, useState } from "react"
import { useParams, useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { UtensilsCrossed } from "lucide-react"

import { cn } from "@/lib/utils"
import { getPublicMenu, type PublicMenu } from "@/services/tablesApi"

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Cardápio digital (QR Code da mesa): só leitura, sem login, pensado para o celular. */
export function PublicMenuPage() {
  const { orgId = "" } = useParams()
  const [params] = useSearchParams()
  const branchId = params.get("filial")
  const menu = useQuery({
    queryKey: ["public-menu", orgId, branchId],
    queryFn: () => getPublicMenu(orgId, branchId),
    enabled: /^[0-9a-f-]{36}$/i.test(orgId),
    staleTime: 60_000,
    retry: 1,
  })
  const [section, setSection] = useState("")

  const sections = useMemo(() => groupSections(menu.data), [menu.data])

  if (menu.isLoading) return <Shell><p className="py-16 text-center text-sm text-gray-500">Carregando o cardápio...</p></Shell>
  if (menu.isError || !menu.data) {
    return (
      <Shell>
        <p className="py-16 text-center text-sm text-gray-500">Cardápio indisponível. Peça o cardápio ao garçom.</p>
      </Shell>
    )
  }

  const visible = section ? sections.filter((s) => s.name === section) : sections

  return (
    <Shell>
      <header className="space-y-1 pb-3 pt-6 text-center">
        <h1 className="text-2xl font-bold">{menu.data.store}</h1>
        {menu.data.branch ? <p className="text-sm text-gray-500">{menu.data.branch}</p> : null}
      </header>

      {sections.length > 1 ? (
        <nav className="sticky top-0 z-10 -mx-4 flex gap-2 overflow-x-auto bg-white/95 px-4 py-2 backdrop-blur">
          {["", ...sections.map((s) => s.name)].map((name) => (
            <button
              key={name || "all"}
              type="button"
              onClick={() => setSection(name)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-sm",
                section === name ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 text-gray-700"
              )}
            >
              {name || "Tudo"}
            </button>
          ))}
        </nav>
      ) : null}

      {sections.length === 0 ? <p className="py-16 text-center text-sm text-gray-500">Nenhum item no cardápio agora.</p> : null}

      {visible.map((s) => (
        <section key={s.name} className="pt-4">
          <h2 className="pb-2 text-lg font-semibold">{s.name}</h2>
          <ul className="divide-y rounded-xl border">
            {s.items.map((item) => {
              const extras = item.options.flatMap((g) => g.options.map((o) => (o.price > 0 ? `${o.name} +${money(o.price)}` : o.name)))
              return (
                <li key={item.id} className={cn("flex gap-3 p-3", item.sold_out && "opacity-50")}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={cn("font-medium", item.sold_out && "line-through")}>{item.name}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{item.sold_out ? "Esgotado" : money(item.price)}</span>
                    </div>
                    {item.description ? <p className="mt-0.5 text-sm text-gray-600">{item.description}</p> : null}
                    {extras.length > 0 ? <p className="mt-1 text-xs text-gray-500">{extras.join(" · ")}</p> : null}
                  </div>
                  {item.image_url ? (
                    <img src={item.image_url} alt="" loading="lazy" className="size-20 shrink-0 rounded-lg object-cover" />
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      <footer className="py-8 text-center text-xs text-gray-400">Faça o seu pedido com o garçom.</footer>
    </Shell>
  )
}

function groupSections(menu: PublicMenu | null | undefined) {
  const map = new Map<string, PublicMenu["items"]>()
  for (const item of menu?.items ?? []) {
    const list = map.get(item.section) ?? []
    list.push(item)
    map.set(item.section, list)
  }
  return [...map.entries()].map(([name, items]) => ({ name, items }))
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <main className="mx-auto max-w-xl px-4">
        {children}
        <div className="flex items-center justify-center gap-1 pb-6 text-[11px] text-gray-300">
          <UtensilsCrossed className="size-3" />
          Unyx Enterprise
        </div>
      </main>
    </div>
  )
}
