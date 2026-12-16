import { useState } from "react"
import { AlertTriangle, Info, Megaphone, X } from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { isOrgAdminRole } from "@/hooks/useBilling"
import { useAnnouncements } from "@/hooks/usePlatform"
import { cn } from "@/lib/utils"
import type { Announcement } from "@/services/platformApi"

import { visibleAnnouncements } from "./platformLabels"

const DISMISSED_KEY = "unyx.dismissedAnnouncements"

const levelClass: Record<Announcement["level"], string> = {
  info: "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100",
  warning: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100",
  critical: "border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-100",
}

const levelIcon = { info: Info, warning: Megaphone, critical: AlertTriangle }

function readDismissed(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]")
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

/** Uma faixa de comunicado. `onDismiss` ausente: não mostra o botão de fechar. */
export function AnnouncementCard({ announcement, onDismiss }: { announcement: Announcement; onDismiss?: () => void }) {
  const Icon = levelIcon[announcement.level]
  return (
    <div
      role={announcement.level === "critical" ? "alert" : "status"}
      className={cn("flex items-start gap-2 border-b px-4 py-2 text-sm", levelClass[announcement.level])}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <span className="font-semibold">{announcement.title}</span>
        <span className="whitespace-pre-line"> — {announcement.body}</span>
      </div>
      {onDismiss ? (
        <button type="button" aria-label="Dispensar comunicado" className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10" onClick={onDismiss}>
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  )
}

/** Comunicados da equipe Ostrian no topo do app. Urgentes não podem ser dispensados. */
export function AnnouncementsBanner() {
  const { profile } = useAuth()
  const announcements = useAnnouncements()
  const [dismissed, setDismissed] = useState<string[]>(readDismissed)

  const isOrgAdmin = isOrgAdminRole(profile?.role)
  const list = visibleAnnouncements(announcements.data ?? [], dismissed).filter(
    (a) => a.audience === "all" || isOrgAdmin
  )
  if (list.length === 0) return null

  function dismiss(id: string) {
    const next = [...new Set([...dismissed, id])].slice(-50)
    setDismissed(next)
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next))
    } catch {
      // Sem armazenamento local: dispensa só nesta sessão.
    }
  }

  return (
    <div>
      {list.map((a) => (
        <AnnouncementCard
          key={a.id}
          announcement={a}
          onDismiss={a.level === "critical" ? undefined : () => dismiss(a.id)}
        />
      ))}
    </div>
  )
}
