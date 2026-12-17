import { Plus, Trash2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import type { Product } from "@/types/domain"

import { EntityPicker } from "../erp/ui"
import { emptyGroupDraft, newId, type OptionDraft, type OptionGroupDraft } from "./menuOptions"

/** Grupos de opções do produto no cadastro (ponto da carne, tamanho, adicionais). */
export function OptionGroupsEditor({
  value,
  onChange,
  ingredients = [],
}: {
  value: OptionGroupDraft[]
  onChange: (next: OptionGroupDraft[]) => void
  /** Insumos e preparos: o adicional pode gastar um deles (baixa no estoque ao fechar a conta). */
  ingredients?: Product[]
}) {
  const update = (id: string, patch: Partial<OptionGroupDraft>) =>
    onChange(value.map((group) => (group.id === id ? { ...group, ...patch } : group)))
  const patchOption = (group: OptionGroupDraft, optionId: string, patch: Partial<OptionDraft>) =>
    update(group.id, { options: group.options.map((o) => (o.id === optionId ? { ...o, ...patch } : o)) })
  const items = ingredients.map((p) => ({ id: p.id, label: p.name, hint: p.unit }))

  return (
    <section className="space-y-2 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">Opções e adicionais</div>
          <p className="text-xs text-muted-foreground">
            O garçom escolhe na comanda e a cozinha vê junto do pedido. O valor do adicional soma no preço do item.
            {ingredients.length > 0 ? " Se o adicional gasta um insumo (ex.: Bacon 0,03 kg), escolha em \"Gasta\" e ele sai do estoque ao fechar a conta." : ""}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, emptyGroupDraft()])}>
          <Plus className="size-3.5" />
          Grupo
        </Button>
      </div>

      {value.map((group, groupIndex) => (
        <div key={group.id} className="space-y-2 rounded-md bg-slate-50 p-2 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label={`Nome do grupo ${groupIndex + 1}`}
              className="h-8 min-w-40 flex-1"
              placeholder="Grupo (ex.: Ponto da carne, Adicionais)"
              maxLength={40}
              value={group.name}
              onChange={(e) => update(group.id, { name: e.target.value })}
            />
            <label className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={group.required}
                onChange={(e) => update(group.id, { required: e.target.checked })}
              />
              Obrigatório
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              Escolhe até
              <Input
                aria-label={`Máximo do grupo ${groupIndex + 1}`}
                className="h-8 w-14"
                type="number"
                min={1}
                max={30}
                value={group.max}
                onChange={(e) => update(group.id, { max: e.target.value })}
              />
            </label>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remover grupo ${group.name || groupIndex + 1}`}
              onClick={() => onChange(value.filter((g) => g.id !== group.id))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
          <div className="space-y-1 pl-2">
            {group.options.map((option, optionIndex) => {
              const ingredient = ingredients.find((p) => p.id === option.ingredientId) ?? null
              return (
              <div key={option.id} className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label={`Opção ${optionIndex + 1} do grupo ${groupIndex + 1}`}
                  className="h-8 min-w-40 flex-1"
                  placeholder="Opção (ex.: Ao ponto, Bacon)"
                  maxLength={40}
                  value={option.name}
                  onChange={(e) =>
                    update(group.id, {
                      options: group.options.map((o) => (o.id === option.id ? { ...o, name: e.target.value } : o)),
                    })
                  }
                />
                <Input
                  aria-label={`Preço da opção ${optionIndex + 1} do grupo ${groupIndex + 1}`}
                  className="h-8 w-24"
                  inputMode="decimal"
                  placeholder="+ R$ 0,00"
                  value={option.price}
                  onChange={(e) =>
                    update(group.id, {
                      options: group.options.map((o) => (o.id === option.id ? { ...o, price: e.target.value } : o)),
                    })
                  }
                />
                {ingredients.length > 0 ? (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <span>Gasta</span>
                    <EntityPicker
                      className="w-44"
                      items={items}
                      value={option.ingredientId ?? ""}
                      onChange={(id) => patchOption(group, option.id, { ingredientId: id })}
                      placeholder="nada do estoque"
                    />
                    {ingredient ? (
                      <label className="flex items-center gap-1">
                        <Input
                          aria-label={`Quanto ${option.name || `a opção ${optionIndex + 1}`} gasta`}
                          className="h-8 w-20"
                          inputMode="decimal"
                          placeholder="0"
                          value={option.amount ?? ""}
                          onChange={(e) => patchOption(group, option.id, { amount: e.target.value })}
                        />
                        {ingredient.unit}
                      </label>
                    ) : null}
                  </div>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover opção ${option.name || optionIndex + 1}`}
                  onClick={() => update(group.id, { options: group.options.filter((o) => o.id !== option.id) })}
                >
                  <X className="size-4" />
                </Button>
              </div>
              )
            })}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => update(group.id, { options: [...group.options, { id: newId(), name: "", price: "" }] })}
            >
              <Plus className="size-3.5" />
              Opção
            </Button>
          </div>
        </div>
      ))}
    </section>
  )
}
