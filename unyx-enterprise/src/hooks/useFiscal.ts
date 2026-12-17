import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import {
  getFiscalBranchStatus,
  getFiscalSettings,
  listSaleFiscalGaps,
  saveFiscalSettings,
  type FiscalSettingsInput,
} from "@/services/fiscalApi"

export function useFiscalSettings(branchId: string | null) {
  return useQuery({
    queryKey: ["fiscal-settings", branchId],
    queryFn: () => getFiscalSettings(branchId!),
    enabled: Boolean(branchId),
    retry: false,
  })
}

export function useFiscalBranchStatus(branchId: string | null) {
  return useQuery({
    queryKey: ["fiscal-branch-status", branchId],
    queryFn: () => getFiscalBranchStatus(branchId!),
    enabled: Boolean(branchId),
  })
}

export function useSaveFiscalSettings() {
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: FiscalSettingsInput) => saveFiscalSettings(profile!.organization_id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["fiscal-settings"] })
      await queryClient.invalidateQueries({ queryKey: ["fiscal-branch-status"] })
      toast.success("Configuração fiscal salva.")
    },
  })
}

export function useSaleFiscalGaps(saleIds: string[]) {
  return useQuery({
    queryKey: ["sale-fiscal-gaps", saleIds],
    queryFn: () => listSaleFiscalGaps(saleIds),
    enabled: saleIds.length > 0,
  })
}
