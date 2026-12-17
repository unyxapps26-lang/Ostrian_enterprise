import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react"
import { Link } from "react-router-dom"

import { cn } from "@/lib/utils"

import type { RestaurantAlert } from "./restaurantDay"

/** "Precisa de atenção agora": os avisos do salão, mais graves e mais antigos primeiro. */
export function RestaurantAlertList({
  alerts,
  limit,
  dense = false,
  emptyText = "Nada pedindo atenção no salão e na cozinha agora.",
}: {
  alerts: RestaurantAlert[]
  limit?: number
  /** Linhas mais baixas, para painéis lado a lado. */
  dense?: boolean
  emptyText?: string
}) {
  if (alerts.length === 0) {
    return (
      <p
        className={cn(
          "flex items-center gap-2 border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200",
          dense ? "rounded-lg px-3 py-2 text-xs" : "rounded-2xl px-4 py-3 text-sm"
        )}
      >
        <CheckCircle2 className="size-4 shrink-0" />
        {emptyText}
      </p>
    )
  }
  const shown = limit ? alerts.slice(0, limit) : alerts
  return (
    <ul className={dense ? "space-y-1.5" : "space-y-2"}>
      {shown.map((alert) => (
        <li key={alert.key}>
          <Link
            to={alert.to}
            className={cn(
              "group flex items-start gap-3 border transition hover:shadow-sm",
              dense ? "rounded-lg px-3 py-2" : "rounded-2xl px-4 py-3",
              alert.severity === "danger"
                ? "border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10"
                : "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
            )}
          >
            <AlertTriangle
              className={cn(
                "mt-0.5 size-4 shrink-0",
                alert.severity === "danger" ? "text-rose-600 dark:text-rose-300" : "text-amber-600 dark:text-amber-300"
              )}
            />
            <span className="min-w-0 flex-1">
              <span className={cn("block font-semibold text-[color:var(--text-primary)]", dense ? "text-xs" : "text-sm")}>
                {alert.title}
              </span>
              <span className="block text-xs text-[color:var(--text-muted)]">{alert.detail}</span>
            </span>
            <ArrowRight className="mt-0.5 size-4 shrink-0 text-[color:var(--text-muted)] transition group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
      {limit && alerts.length > limit ? (
        <li>
          <Link to="/app/alerts" className="text-xs font-medium text-[color:var(--primary)] hover:underline">
            Ver todos os {alerts.length} avisos
          </Link>
        </li>
      ) : null}
    </ul>
  )
}
