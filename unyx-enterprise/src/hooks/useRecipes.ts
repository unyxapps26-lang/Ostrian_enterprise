import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import {
  deleteRecipe,
  getRecipeCmv,
  getRecipeConsumption,
  listRecipes,
  listRecipeVersions,
  producePreparation,
  saveRecipe,
} from "@/services/recipesApi"

const KEY = "recipes"

export function useRecipes() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: [KEY, "list", profile?.organization_id],
    queryFn: listRecipes,
    enabled: Boolean(profile),
  })
}

export function useRecipeVersions(recipeId: string | null) {
  return useQuery({
    queryKey: [KEY, "versions", recipeId],
    queryFn: () => listRecipeVersions(recipeId as string),
    enabled: Boolean(recipeId),
  })
}

export function useRecipeConsumption(from: string, to: string) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: [KEY, "consumption", profile?.organization_id, from, to],
    queryFn: () => getRecipeConsumption(from, to),
    enabled: Boolean(profile && from && to),
  })
}

export function useRecipeCmv(from: string, to: string, branchId: string | null) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: [KEY, "cmv", profile?.organization_id, from, to, branchId],
    queryFn: () => getRecipeCmv(from, to, branchId),
    enabled: Boolean(profile && from && to),
  })
}

export function useSaveRecipe() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: saveRecipe,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [KEY] })
      toast.success("Ficha técnica salva.")
    },
  })
}

export function useDeleteRecipe() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteRecipe,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [KEY] })
      toast.success("Ficha técnica excluída.")
    },
    onError: (error) => toast.error(error.message),
  })
}

export function useProducePreparation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: producePreparation,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["pos-products"] }),
        queryClient.invalidateQueries({ queryKey: [KEY] }),
      ])
      toast.success("Produção registrada: ingredientes baixados e lote somado ao estoque.")
    },
  })
}
