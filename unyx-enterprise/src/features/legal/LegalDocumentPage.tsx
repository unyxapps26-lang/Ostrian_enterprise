import type { ReactNode } from "react"
import { Activity, ArrowLeft } from "lucide-react"
import { Link } from "react-router-dom"

import { LEGAL_VERSION_LABEL } from "./legalVersion"
import { PRODUCT_NAME } from "@/lib/brand"

export interface LegalSection {
  title: string
  body: ReactNode
}

/** Página pública de documento legal (Termos de Uso, Política de Privacidade). */
export function LegalDocumentPage({
  title,
  intro,
  sections,
}: {
  title: string
  intro: ReactNode
  sections: LegalSection[]
}) {
  return (
    <main className="min-h-screen bg-[color:var(--bg-app)] text-[color:var(--text-primary)]">
      <header className="border-b border-[color:var(--border-soft)] bg-[color:var(--bg-surface)]">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-[color:var(--primary)] text-[color:var(--primary-foreground)]">
              <Activity className="size-4" />
            </div>
            <span className="font-semibold">{PRODUCT_NAME}</span>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)]"
          >
            <ArrowLeft className="size-4" />
            Voltar
          </Link>
        </div>
      </header>

      <article className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-[color:var(--text-muted)]">
          Versão vigente desde {LEGAL_VERSION_LABEL}
        </p>
        <div className="mt-6 space-y-3 text-[15px] leading-7 text-[color:var(--text-secondary)]">{intro}</div>

        <nav aria-label="Sumário" className="mt-8 rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-5">
          <div className="text-sm font-medium">Sumário</div>
          <ol className="mt-2 grid list-decimal gap-1 pl-5 text-sm text-[color:var(--text-muted)] sm:grid-cols-2">
            {sections.map((section, index) => (
              <li key={section.title}>
                <a href={`#secao-${index + 1}`} className="hover:text-[color:var(--text-primary)]">
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-10 space-y-10">
          {sections.map((section, index) => (
            <section key={section.title} id={`secao-${index + 1}`} className="scroll-mt-6">
              <h2 className="text-lg font-semibold">
                {index + 1}. {section.title}
              </h2>
              <div className="mt-3 space-y-3 text-[15px] leading-7 text-[color:var(--text-secondary)] [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">
                {section.body}
              </div>
            </section>
          ))}
        </div>
      </article>
    </main>
  )
}
