// Moldura dos blocos dos painéis (restaurante e Atacado/Varejo): título com ícone, dica e link.

import type { ReactNode } from "react"
import { ArrowRight, type LucideIcon } from "lucide-react"
import { Link } from "react-router-dom"

import { cn } from "@/lib/utils"

export function Panel({
  title,
  icon: Icon,
  hint,
  link,
  className,
  children,
}: {
  title: string
  icon: LucideIcon
  hint?: ReactNode
  link?: { to: string; label: string }
  className?: string
  children: ReactNode
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col rounded-xl border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]",
        className
      )}
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <Icon className="size-4 shrink-0 text-[color:var(--primary)]" />
        <h2 className="text-sm font-semibold text-[color:var(--text-primary)]">{title}</h2>
        {hint ? <span className="truncate text-xs text-muted-foreground">{hint}</span> : null}
        {link ? (
          <Link
            to={link.to}
            className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[color:var(--primary)] hover:underline"
          >
            {link.label}
            <ArrowRight className="size-3" />
          </Link>
        ) : null}
      </header>
      <div className="flex-1 p-3">{children}</div>
    </section>
  )
}

export function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted-foreground">{children}</p>
}

