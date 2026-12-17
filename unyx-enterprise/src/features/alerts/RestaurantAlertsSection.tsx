import { UtensilsCrossed, Users } from "lucide-react"

import { RestaurantAlertList } from "@/features/restaurant/RestaurantTodayPanel"
import { useRestaurantDay } from "@/features/restaurant/useRestaurantDay"

/** Restaurante: avisos do salão e da cozinha primeiro; a equipe vem logo abaixo. */
export function RestaurantAlertsSection() {
  const { day, loading, error } = useRestaurantDay()
  const danger = day.alerts.filter((alert) => alert.severity === "danger").length
  return (
    <section aria-labelledby="alerts-salon" className="space-y-3">
      <h2 id="alerts-salon" className="flex flex-wrap items-center gap-2 text-base font-semibold text-[color:var(--text-primary)]">
        <UtensilsCrossed className="size-4 text-[color:var(--primary)]" />
        Salão e cozinha
        {!loading && day.alerts.length > 0 ? (
          <span className="text-xs font-normal text-[color:var(--text-muted)]">
            {day.alerts.length} {day.alerts.length === 1 ? "aviso" : "avisos"}
            {danger > 0 ? `, ${danger} urgente${danger === 1 ? "" : "s"}` : ""}
          </span>
        ) : null}
      </h2>
      {error ? (
        <p className="text-sm text-rose-600 dark:text-rose-300">Não foi possível carregar o salão: {error.message}</p>
      ) : loading ? (
        <div className="h-14 animate-pulse rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)]" />
      ) : (
        <RestaurantAlertList alerts={day.alerts} />
      )}
      <h2 className="flex items-center gap-2 pt-2 text-base font-semibold text-[color:var(--text-primary)]">
        <Users className="size-4 text-[color:var(--primary)]" />
        Equipe
      </h2>
    </section>
  )
}
