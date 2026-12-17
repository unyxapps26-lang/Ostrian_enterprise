import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import { addTableOrderPizzas, getPizzaConfig, savePizzaConfig, type PizzaLine } from "@/services/pizzaApi"

const PIZZA = "pizza-config"

/** Tamanhos e bordas da pizzaria (null = script do banco ainda não rodou). */
export function usePizzaConfig() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: [PIZZA, profile?.organization_id],
    queryFn: getPizzaConfig,
    enabled: Boolean(profile?.organization_id),
    staleTime: 5 * 60_000,
  })
}

export function useSavePizzaConfig() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: savePizzaConfig,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [PIZZA] }),
    onError: (error: Error) => toast.error(error.message),
  })
}

export function useAddTableOrderPizzas() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { orderId: string; pizzas: PizzaLine[] }) => addTableOrderPizzas(input.orderId, input.pizzas),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["table-orders"] }),
  })
}
