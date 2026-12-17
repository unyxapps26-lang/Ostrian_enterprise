import { Activity, Building2, CalendarCheck, Users } from "lucide-react"

import { StateBlock } from "@/components/shared/StateBlock"
import { DataTable, MetricGrid, SectionCard, cellClass, rowClass } from "@/features/erp/ui"
import { Pill } from "@/features/reports/reportKit"
import { usePlatformLive } from "@/hooks/usePlatform"
import { formatDateTimeBR } from "@/lib/format"

import { centsToBRL } from "../../billing/billingLabels"
import { eventLabel, eventTone, relativeTime } from "../platformLabels"

export function LiveTab() {
  const live = usePlatformLive()

  if (live.isLoading) return <StateBlock type="loading" title="Carregando tempo real" />
  if (live.isError) return <StateBlock type="error" title="Erro ao carregar" description={live.error.message} />
  const l = live.data
  if (!l) return null

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
        </span>
        Atualiza a cada 20 segundos · última leitura {formatDateTimeBR(l.generated_at)}
      </div>

      <MetricGrid
        metrics={[
          { title: "Usuários online (15 min)", value: l.users_15m, detail: `${l.users_60m} na última hora`, icon: <Users /> },
          { title: "Usuários em 24 h", value: l.users_24h, detail: "Pessoas que entraram no app hoje", icon: <Activity /> },
          { title: "Empresas ativas (1 h)", value: l.orgs_60m, detail: "Com alguém usando na última hora", icon: <Building2 /> },
          {
            title: "Empresas ativas (24 h)",
            value: l.orgs_24h ?? "—",
            detail: "Com alguém entrando no app nas últimas 24 horas",
            icon: <CalendarCheck />,
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Empresas com acesso (24 h)"
          footer="Só a atividade de acesso. Vendas, clientes e pessoas de cada empresa são dela e não aparecem aqui."
        >
          {l.active_orgs.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhum acesso nas últimas 24 horas</p>
          ) : (
            <DataTable head={["Empresa", "Online agora", "Último acesso"]}>
              {l.active_orgs.map((org) => (
                <tr key={org.id} className={rowClass}>
                  <td className={cellClass}>
                    <div className="font-medium">{org.name}</div>
                  </td>
                  <td className={cellClass}>{org.users_online}</td>
                  <td className={`${cellClass} text-xs text-muted-foreground`}>{relativeTime(org.last_seen_at)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </SectionCard>

        <SectionCard title="Acontecimentos recentes">
          {l.events.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nada aconteceu ainda</p>
          ) : (
            <ul className="divide-y">
              {l.events.map((event, index) => (
                <li key={`${event.at}-${index}`} className="flex items-center gap-2 py-2 text-sm">
                  <Pill tone={eventTone[event.kind]}>{eventLabel[event.kind]}</Pill>
                  <span className="min-w-0 flex-1 truncate">{event.organization ?? "—"}</span>
                  {event.amount_cents != null ? <span className="font-medium">{centsToBRL(event.amount_cents)}</span> : null}
                  <span className="w-20 text-right text-xs text-muted-foreground" title={formatDateTimeBR(event.at)}>
                    {relativeTime(event.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  )
}
