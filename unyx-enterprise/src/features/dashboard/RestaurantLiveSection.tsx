import { Radio } from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { RestaurantAlertList, RestaurantDayCards, RestaurantDayStrip } from "@/features/restaurant/RestaurantTodayPanel"
import { useRestaurantDay } from "@/features/restaurant/useRestaurantDay"
import { canAccessUser, type PermissionKey } from "@/lib/permissions"

/** Topo do Dashboard no restaurante: o salão e a cozinha agora, antes dos números da equipe. */
export function RestaurantLiveSection() {
  const { profile } = useAuth()
  const { day, loading, error } = useRestaurantDay()
  if (!profile) return null
  const can = (perm: PermissionKey) => canAccessUser(profile, perm)
  const seesSalon = can("pos_tables") || can("production_orders")

  return (
    <section aria-labelledby="dash-salon" className="space-y-3">
      <h2 id="dash-salon" className="flex items-center gap-2 text-base font-semibold text-[color:var(--text-primary)]">
        <Radio className="size-4 text-[color:var(--primary)]" />
        Salão agora
      </h2>
      {error ? (
        <p className="text-sm text-rose-600 dark:text-rose-300">Não foi possível carregar o salão: {error.message}</p>
      ) : (
        <>
          <RestaurantDayCards day={day} loading={loading} can={can} />
          {seesSalon && !loading ? (
            <>
              <RestaurantDayStrip day={day} />
              <RestaurantAlertList alerts={day.alerts} limit={6} />
            </>
          ) : null}
        </>
      )}
    </section>
  )
}
