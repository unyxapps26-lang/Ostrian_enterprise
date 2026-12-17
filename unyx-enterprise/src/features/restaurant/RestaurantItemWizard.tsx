import { useMemo } from "react"
import { ArrowLeft, ArrowRight, BookOpenText, CircleDollarSign, Tag } from "lucide-react"

import { Button } from "@/components/ui/button"
import { usePizzaConfig } from "@/hooks/usePizza"
import { cn } from "@/lib/utils"
import type { Recipe } from "@/services/recipesApi"
import type { Product } from "@/types/domain"

import { parseDecimal } from "../erp/helpers"
import { PriceAdvisor } from "../recipes/PriceAdvisor"
import { RecipeLinesEditor } from "../recipes/RecipeLinesEditor"
import { draftCost, hasRecipe, type RecipeDraft } from "../recipes/recipeDraft"
import { RestaurantProductFields } from "./RestaurantProductFields"
import { restaurantItemType, type RestaurantProductForm } from "./restaurantProduct"
import { WIZARD_STEPS, type WizardStep } from "./restaurantWizard"

const STEP_META: Record<WizardStep, { label: string; icon: typeof Tag }> = {
  item: { label: "Item", icon: Tag },
  recipe: { label: "Ficha técnica", icon: BookOpenText },
  sale: { label: "Preço e preparo", icon: CircleDollarSign },
}

/**
 * Cadastro do item do restaurante. Prato e sabor de pizza vão em etapas:
 * 1) o que é (nome, seção, descrição); 2) ficha técnica (opcional, mostra o custo);
 * 3) preço com CMV e preço sugerido, preparo e opções. Insumo e revenda ficam numa tela só.
 */
export function RestaurantItemWizard({
  form,
  patch,
  categories,
  branches,
  onBranchChange,
  editing,
  products,
  recipes,
  draft,
  onDraftChange,
  step,
  onStep,
  dishId,
  withRecipe,
  onWithRecipe,
  hadRecipe,
}: {
  /** Item com ficha técnica (false = custo informado à mão, sem baixa de ingredientes). */
  withRecipe: boolean
  onWithRecipe: (value: boolean) => void
  /** O item já tinha ficha (escolher "Sem" exclui ao salvar). */
  hadRecipe: boolean
  form: RestaurantProductForm
  patch: (values: Partial<RestaurantProductForm>) => void
  categories: Array<{ id: string; name: string }>
  branches: Array<{ id: string; name: string }>
  onBranchChange: (branchId: string) => void
  editing: boolean
  products: Product[]
  recipes: Recipe[]
  draft: RecipeDraft
  onDraftChange: (draft: RecipeDraft) => void
  step: WizardStep
  onStep: (step: WizardStep) => void
  dishId: string | null
}) {
  const type = restaurantItemType(form)
  const pizza = usePizzaConfig()
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const ingredients = useMemo(() => products.filter((p) => p.menu_item === false && p.active !== false), [products])
  const fields = { form, patch, categories, branches, onBranchChange, editing, ingredients }

  if (type !== "dish" && type !== "pizza") return <RestaurantProductFields {...fields} />

  const cost = withRecipe && hasRecipe(draft) ? draftCost(draft, productById).portion : null
  const index = WIZARD_STEPS.indexOf(step)
  const baseSize = pizza.data?.sizes.find((s) => s.recipe_factor === 1) ?? pizza.data?.sizes[0]
  const byWeight = form.unit === "kg"

  return (
    <div className="space-y-4">
      <ol className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" aria-label="Etapas do cadastro">
        {WIZARD_STEPS.map((key, i) => {
          const Icon = STEP_META[key].icon
          const on = key === step
          return (
            <li key={key}>
              <button
                type="button"
                aria-current={on ? "step" : undefined}
                onClick={() => onStep(key)}
                className={cn(
                  "flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium sm:text-sm",
                  on ? "bg-[color:var(--bg-surface)] shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full text-[11px]",
                    on ? "bg-primary text-primary-foreground" : i < index ? "bg-primary/20 text-primary" : "bg-background"
                  )}
                >
                  {i + 1}
                </span>
                <Icon className="hidden size-4 sm:block" />
                {STEP_META[key].label}
              </button>
            </li>
          )
        })}
      </ol>

      {step === "item" ? <RestaurantProductFields {...fields} section="item" /> : null}

      {step === "recipe" ? (
        <div className="space-y-3">
          <div role="radiogroup" aria-label="Ficha técnica" className="grid gap-2 sm:grid-cols-2">
            {(
              [
                [true, "Com ficha técnica", "Custo calculado pelos ingredientes e baixa no estoque a cada venda."],
                [false, "Sem ficha técnica", "Você informa o custo na próxima etapa. Os ingredientes não saem do estoque."],
              ] as const
            ).map(([value, title, hint]) => (
              <button
                key={title}
                type="button"
                role="radio"
                aria-checked={withRecipe === value}
                onClick={() => onWithRecipe(value)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                  withRecipe === value ? "border-primary bg-primary/10 ring-1 ring-primary" : "hover:bg-muted"
                )}
              >
                <span className="block font-medium">{title}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </button>
            ))}
          </div>
          {!withRecipe ? (
            <p className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
              {hadRecipe
                ? "A ficha técnica atual deste item será excluída ao salvar."
                : "Tudo certo: siga para Preço e preparo. Dá para montar a ficha depois, em Fichas técnicas ou editando o item."}
            </p>
          ) : (
          <>
          <p className="text-xs text-muted-foreground">
            {type === "pizza"
              ? `Ingredientes da pizza inteira no tamanho ${baseSize?.name ?? "de fator 1"}. Os outros tamanhos usam o fator (ex.: 0,7 = 70%). No meio a meio cada sabor gasta a sua fração.`
              : "Linhas vazias são ignoradas: sem nenhum ingrediente o item salva sem ficha."}
          </p>
          <RecipeLinesEditor
            draft={draft}
            onChange={onDraftChange}
            products={products}
            recipes={recipes}
            dishId={dishId}
            yieldLabel={type === "pizza" ? "Rende (pizzas)" : "Rende (porções)"}
            yieldHint={type === "pizza" ? "Normalmente 1: a ficha é de uma pizza inteira." : "Ex.: a panela de arroz rende 10 porções."}
          />
          </>
          )}
        </div>
      ) : null}

      {step === "sale" ? (
        <div className="space-y-3">
          {type === "dish" ? (
            <PriceAdvisor
              portionCost={cost ?? (parseDecimal(form.cost_price) || 0)}
              price={parseDecimal(form.price) || 0}
              label={byWeight ? "Preço por kg" : "Preço de venda"}
              onUsePrice={(value) => patch({ price: value.toFixed(2) })}
            />
          ) : null}
          <RestaurantProductFields {...fields} section="sale" recipeCost={cost} />
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 border-t pt-3">
        {index > 0 ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onStep(WIZARD_STEPS[index - 1])}>
            <ArrowLeft className="size-4" />
            {STEP_META[WIZARD_STEPS[index - 1]].label}
          </Button>
        ) : (
          <span />
        )}
        {index < WIZARD_STEPS.length - 1 ? (
          <Button type="button" variant="outline" size="sm" onClick={() => onStep(WIZARD_STEPS[index + 1])}>
            Próximo: {STEP_META[WIZARD_STEPS[index + 1]].label}
            <ArrowRight className="size-4" />
          </Button>
        ) : null}
      </div>
    </div>
  )
}
