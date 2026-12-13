import { useBranches, useOrganization } from "@/hooks/useUnyxData"

import type { BillStore } from "./billPrint"

/** Cabeçalho da conta impressa: nome fantasia, documento e filial. */
export function useBillStore(branchId: string | null | undefined): BillStore {
  const organization = useOrganization().data
  const branches = useBranches().data ?? []
  const branch = branches.find((item) => item.id === branchId)
  return {
    name: organization?.trade_name || organization?.name || "Restaurante",
    document: organization?.document ?? null,
    branch: branches.length > 1 ? branch?.name ?? null : null,
  }
}
