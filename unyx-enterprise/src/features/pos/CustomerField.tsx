import { forwardRef, useMemo, useState } from "react"
import { Search, UserCheck, UserPlus, X } from "lucide-react"
import { Popover as PopoverPrimitive } from "radix-ui"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { Customer } from "@/types/domain"

const MAX_RESULTS = 50

function digits(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "")
}

// Campo único do carrinho: busca o cliente cadastrado ou, sem escolher ninguém,
// o texto digitado vira o nome no cupom.
export const CustomerField = forwardRef<
  HTMLInputElement,
  {
    customers: Customer[]
    selectedId: string
    name: string
    onSelect: (customerId: string) => void
    onNameChange: (name: string) => void
    onNewCustomer: () => void
    shortcut?: React.ReactNode
    inputClassName?: string
    buttonClassName?: string
  }
>(function CustomerField(
  { customers, selectedId, name, onSelect, onNameChange, onNewCustomer, shortcut, inputClassName, buttonClassName },
  ref
) {
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const selected = selectedId ? customers.find((customer) => customer.id === selectedId) ?? null : null

  const results = useMemo(() => {
    const query = name.trim().toLocaleLowerCase("pt-BR")
    const queryDigits = digits(query)
    const matches = query
      ? customers.filter(
          (customer) =>
            customer.name.toLocaleLowerCase("pt-BR").includes(query) ||
            customer.customer_code.toLocaleLowerCase("pt-BR").includes(query) ||
            (queryDigits.length >= 3 &&
              (digits(customer.phone).includes(queryDigits) || digits(customer.document).includes(queryDigits)))
        )
      : customers
    return matches.slice(0, MAX_RESULTS)
  }, [customers, name])

  const showList = open && !selected && results.length > 0

  function choose(customer: Customer) {
    onSelect(customer.id)
    setOpen(false)
  }

  function clear() {
    onSelect("")
    onNameChange("")
  }

  return (
    <div className="flex gap-2">
      <PopoverPrimitive.Root open={showList} onOpenChange={setOpen}>
        <PopoverPrimitive.Anchor asChild>
          <div data-customer-field className="relative min-w-0 flex-1">
            {selected ? (
              <UserCheck className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-green-500" />
            ) : (
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 opacity-50" />
            )}
            <input
              ref={ref}
              value={name}
              placeholder="Cliente: nome, telefone ou código"
              aria-label="Cliente"
              title={selected ? `Cliente cadastrado ${selected.customer_code}` : "Sem cliente escolhido, o texto vai como nome no cupom"}
              onFocus={() => setOpen(true)}
              onChange={(event) => {
                if (selected) onSelect("")
                onNameChange(event.target.value)
                setHighlight(0)
                setOpen(true)
              }}
              onKeyDown={(event) => {
                if (!showList) return
                if (event.key === "ArrowDown") {
                  event.preventDefault()
                  setHighlight((current) => Math.min(current + 1, results.length - 1))
                } else if (event.key === "ArrowUp") {
                  event.preventDefault()
                  setHighlight((current) => Math.max(current - 1, 0))
                } else if (event.key === "Enter" && name.trim()) {
                  event.preventDefault()
                  const customer = results[Math.min(highlight, results.length - 1)]
                  if (customer) choose(customer)
                } else if (event.key === "Escape") {
                  setOpen(false)
                }
              }}
              className={cn(
                "h-9 w-full rounded-lg border pr-14 pl-8 text-sm outline-none transition-colors focus:border-blue-500",
                inputClassName
              )}
            />
            <div className="absolute inset-y-0 right-1.5 flex items-center gap-1">
              {name ? (
                <button
                  type="button"
                  aria-label="Voltar para cliente avulso"
                  title="Voltar para cliente avulso"
                  className="rounded p-0.5 opacity-60 hover:opacity-100"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={clear}
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
              {shortcut}
            </div>
          </div>
        </PopoverPrimitive.Anchor>
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            align="start"
            sideOffset={4}
            onOpenAutoFocus={(event) => event.preventDefault()}
            onInteractOutside={(event) => {
              // Clicar no próprio campo não fecha a lista.
              if ((event.target as HTMLElement).closest?.("[data-customer-field]")) event.preventDefault()
            }}
            className="z-[70] max-h-72 w-[var(--radix-popover-trigger-width)] overflow-y-auto overscroll-contain rounded-xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-1 text-sm text-[color:var(--text-primary)] shadow-[0_16px_40px_rgb(15_23_42/0.18)]"
          >
            {results.map((customer, index) => (
              <button
                key={customer.id}
                type="button"
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[color:var(--bg-surface-soft)]",
                  index === highlight && name.trim() && "bg-[color:var(--bg-surface-soft)]"
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(customer)}
              >
                <span className="min-w-0 truncate font-medium">{customer.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {customer.phone ? `${customer.phone} · ` : ""}
                  {customer.customer_code}
                </span>
              </button>
            ))}
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
      <Button
        type="button"
        size="icon"
        className={buttonClassName}
        variant={buttonClassName ? undefined : "outline"}
        onClick={onNewCustomer}
        aria-label="Novo cliente"
        title="Cadastrar novo cliente"
      >
        <UserPlus className="size-4" />
      </Button>
    </div>
  )
})
