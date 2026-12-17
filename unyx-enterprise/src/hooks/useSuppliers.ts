import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import * as api from "@/services/suppliersApi"

const SUPPLIER = "supplier"
const SUPPLIERS = "suppliers"
const EVALUATIONS = "supplier-evaluations"

function useInvalidate() {
  const queryClient = useQueryClient()
  return (keys: string[]) => Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
}

export function useSupplier(id: string | null) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: [SUPPLIER, id, profile?.organization_id],
    queryFn: () => api.getSupplier(id as string),
    enabled: Boolean(profile && id),
  })
}

export function useSupplierFinance(id: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [SUPPLIER, "finance", id],
    queryFn: () => api.getSupplierFinance(id as string),
    enabled: Boolean(id) && enabled,
    retry: false,
  })
}

/** Sem fornecedor = todas as avaliações da empresa (nota na lista). */
export function useSupplierEvaluations(id: string | null) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: [EVALUATIONS, id, profile?.organization_id],
    queryFn: () => api.listSupplierEvaluations(id),
    enabled: Boolean(profile),
  })
}

export function useSupplierHistory(id: string | null) {
  return useQuery({
    queryKey: [SUPPLIER, "history", id],
    queryFn: () => api.listSupplierHistory(id as string),
    enabled: Boolean(id),
  })
}

/** Erros ficam no próprio formulário (sem aviso solto). */
export function useSaveSupplierRecord() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (input: { id: string | null; data: api.SupplierInput; finance: api.SupplierFinance | null }) => {
      const id = await api.saveSupplierRecord(input.id, input.data)
      if (input.finance) await api.saveSupplierFinance({ ...input.finance, supplier_id: id })
      return id
    },
    onSuccess: async () => {
      await invalidate([SUPPLIER, SUPPLIERS])
      toast.success("Fornecedor salvo.")
    },
  })
}

export function useSetSupplierStatus() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (input: { id: string; status: api.SupplierStatus; reason: string | null }) =>
      api.setSupplierStatus(input.id, input.status, input.reason),
    onSuccess: async () => {
      await invalidate([SUPPLIER, SUPPLIERS])
      toast.success("Situação do fornecedor atualizada.")
    },
  })
}

export function useCreateSupplierEvaluation() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: api.createSupplierEvaluation,
    onSuccess: async (_, input) => {
      await invalidate([EVALUATIONS])
      toast.success(input.kind === "occurrence" ? "Ocorrência registrada." : "Avaliação registrada.")
    },
  })
}

export function useDeleteSupplierEvaluation() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: api.deleteSupplierEvaluation,
    onSuccess: () => invalidate([EVALUATIONS]),
    onError: (error: Error) => toast.error(error.message),
  })
}
