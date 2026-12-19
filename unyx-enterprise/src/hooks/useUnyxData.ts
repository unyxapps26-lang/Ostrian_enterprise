import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import type { DiscountReason } from "@/features/pos/cashierDiscount"
import type { CoinDepositStatus } from "@/features/pos/coinDeposit"
import type { CustomerOrderInput, CustomerOrderStatus } from "@/features/pos/customerOrder"
import type { CoinExchangeResult, CoinRates } from "@/features/pos/coinExchange"
import { eventLabel } from "@/lib/status"
import { useAppStore } from "@/store/useAppStore"
import {
  closeCashSession,
  completeChecklistRun,
  completeSale,
  logPosSaleCancellation,
  copySchedulesFromDate,
  createCustomer,
  createPosCashMovement,
  createProduct,
  createProductCategory,
  createProductVariant,
  createProductionOrder,
  adjustPostAllocationStart,
  allocatePost,
  approveChecklistRun,
  confirmCashMovement,
  createBranch,
  createChecklistProcedure,
  createCommsPost,
  createDeliveryOrder,
  createFiscalDocumentFromSale,
  createCommsPostComment,
  createEmployee,
  createOperationalForm,
  createOperationalNote,
  createOperationalPost,
  createOperationalQueueSignal,
  createSchedule,
  createSector,
  createTrainingItem,
  deactivateEmployees,
  deleteCustomer,
  deleteEmptyBranch,
  deleteProduct,
  deleteProductCategory,
  deleteProductVariant,
  deleteProductionOrder,
  deleteEmployees,
  deleteDeliveryOrder,
  deleteChecklistProcedure,
  deleteOperationalNote,
  cancelFiscalDocument,
  cancelEmployeeBreak,
  deleteSchedulesBulk,
  listSchedulesRange,
  deleteSchedule,
  finalizePostAllocation,
  getOperationalBreakSettings,
  getOrganization,
  getOperationalSettings,
  getSubscription,
  importEmployees,
  importProductCatalog,
  importSchedules,
  getCurrentCashSession,
  getLatestAiAgentSnapshot,
  listAiAgentQueuedActions,
  listAllocationHistory,
  listCashSessions,
  listCustomers,
  listOrganizationModules,
  listPosCashMovements,
  listProductCategories,
  listProductVariants,
  listProducts,
  listProductionOrders,
  listSaleItems,
  listSalePayments,
  listSales,
  openCashSession,
  setupSegmentDefaults,
  updateProduct,
  updateProductCategory,
  updateProductVariant,
  updateProductionOrderStatus,
  updateChecklistProcedure,
  listAllAuditLogs,
  cancelCashierDiscount,
  createStaffMember,
  getStaffStoreCode,
  removeStaffMember,
  setStaffActive,
  setStaffPassword,
  updateStaffProfile,
  createCustomerOrder,
  listCustomerOrders,
  updateCustomerOrder,
  updateCustomerOrderStatus,
  createCashierDiscount,
  createCoinDeposit,
  createCoinExchange,
  getCoinRates,
  listAttendanceEvents,
  listCashierDiscounts,
  listCoinDeposits,
  listCoinExchanges,
  saveCoinRates,
  updateCoinDepositStatus,
  listEmployeeDayAllocations,
  listEmployeeDayEvents,
  listAuditLogs,
  listBranches,
  listDashboardRows,
  listEmployees,
  listCashMovements,
  listChecklistProcedures,
  listChecklistRuns,
  listCommsPosts,
  listCommsPostComments,
  listDeliveryOrders,
  listFiscalDocuments,
  listModules,
  listOperationalForms,
  listOperationalFormResponses,
  listOperationalNotes,
  listNotesBoard,
  listScheduleRecords,
  applyScheduleChanges,
  reconcileSchedulesByScale,
  correctScheduleAttendance,
  listOperationalBreaks,
  listOperationalPosts,
  listOperationalQueueSignals,
  listOperationalStatuses,
  listPostAllocations,
  listReportEvents,
  listSchedules,
  listSectors,
  listTrainingItems,
  listTrainingProgress,
  listUserProfiles,
  listInvitations,
  setUserActive,
  setUserBranch,
  removeUserFromOrg,
  createInvitation,
  cancelInvitation,
  markCommsPostRead,
  recordBreakAlreadyDone,
  startBreakWithoutPost,
  closeOrphanOperationalStatus,
  recordOperationalEvent,
  registerEmployeeBreakDelay,
  releaseEmployeeBreak,
  resolveOperationalQueueSignal,
  rescheduleEmployeeBreak,
  returnEmployeeBreak,
  runAiAgent,
  saveOperationalSettings,
  setTrainingProgress,
  setOperationalFlowStatus,
  submitOperationalFormResponse,
  toggleBranchActive,
  toggleOperationalPost,
  toggleSectorActive,
  transferPostAllocation,
  updateBranch,
  updateAiAgentQueuedActionStatus,
  updateCustomer,
  updateDeliveryOrder,
  updateEmployee,
  updateOperationalForm,
  updateOperationalNote,
  updateCurrentUserPassword,
  updateCurrentUserProfile,
  updateOperationalPost,
  updateOrganization,
  updateOrganizationPlan,
  setRetailSalesMode,
  setMinSalesOrder,
  updateSchedule,
  updateSector,
  updateUserRole,
  verifyPosOperator,
} from "@/services/unyxApi"
import type {
  AiAgentInput,
  AiAgentQueuedActionStatus,
  BulkImportResult,
  ChecklistProcedureInput,
  CompleteSaleInput,
  CustomerInput,
  DeliveryOrderInput,
  EmployeeImportInput,
  ProductInput,
  ProductCatalogImportInput,
  ProductCatalogImportOptions,
  ProductCategoryInput,
  DeleteProductCategoryResult,
  ProductVariantInput,
  ProductionOrderInput,
  OperationalFormInput,
  OperationalFormResponseInput,
  OperationalNoteInput,
  OperationalQueueInput,
  OperationalBreakReleaseInput,
  ScheduleImportInput,
} from "@/services/unyxApi"
import type {
  AttendanceEventType,
  Branch,
  BusinessSegment,
  CashMovementType,
  ChecklistApprovalStatus,
  FiscalDocumentType,
  Invitation,
  OperationalPost,
  OperationalPostType,
  OperationalStatus,
  OperationalSettings,
  OperationalNote,
  OperationalNoteStatus,
  PaymentMethod,
  PosCashMovementType,
  ProductionOrderStatus,
  SalesMode,
  ScheduleStatus,
  SubscriptionPlan,
  TrainingType,
  UserProfile,
} from "@/types/domain"

function useRequiredProfile() {
  const { profile } = useAuth()

  if (!profile) {
    throw new Error("Perfil do usuário ainda não está disponível.")
  }

  return profile
}

function friendlyOperationalActionError(message: string) {
  if (message.includes("Esta acao nao e permitida no status operacional atual.")) {
    return "Nao foi possivel iniciar o intervalo porque o colaborador nao esta em um status permitido. Verifique se ele ja entrou, nao esta em sangria/troca e tente novamente."
  }

  if (message.includes("Confirme a sangria antes de iniciar o intervalo deste caixa.")) {
    return "Confirme a sangria antes de liberar o intervalo deste caixa."
  }

  return message
}

export function useOrganization() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["organization", profile?.organization_id],
    queryFn: () => getOrganization(profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useOperationalSettings(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 0 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: ["operational-settings", profile?.organization_id, effectiveBranchId],
    queryFn: () => getOperationalSettings(profile!, effectiveBranchId),
    enabled: Boolean(profile),
  })
}

export function useBranches() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["branches", profile?.organization_id],
    queryFn: () => listBranches(profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useSectors(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 0 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: ["sectors", profile?.organization_id, effectiveBranchId],
    queryFn: () => listSectors(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useEmployees(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 0 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: ["employees", profile?.organization_id, effectiveBranchId],
    queryFn: () => listEmployees(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useSchedules(workDate: string, branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 1 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: ["schedules", profile?.organization_id, effectiveBranchId, workDate],
    queryFn: () => listSchedules(workDate, effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useSchedulesRange(
  dateFrom: string,
  dateTo: string,
  options?: { enabled?: boolean }
) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["schedules", profile?.organization_id, selectedBranchId, dateFrom, dateTo],
    queryFn: () =>
      listSchedulesRange(dateFrom, dateTo, selectedBranchId, profile!.organization_id),
    enabled:
      Boolean(profile) &&
      Boolean(dateFrom) &&
      Boolean(dateTo) &&
      (options?.enabled ?? true),
  })
}

export function useDeleteSchedulesBulk() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (ids: string[]) => deleteSchedulesBulk(profile, ids),
    onSuccess: (_, ids) => {
      void queryClient.invalidateQueries({ queryKey: ["schedules"] })
      toast.success(`${ids.length} escala(s) excluida(s).`)
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useDashboardRows(workDate: string) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["dashboard", profile?.organization_id, selectedBranchId, workDate],
    queryFn: () => listDashboardRows(workDate, selectedBranchId, profile!.organization_id),
    enabled: Boolean(profile),
    refetchInterval: 45_000,
  })
}

export function useOperationalStatuses() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["operational-status", profile?.organization_id, selectedBranchId],
    queryFn: () => listOperationalStatuses(selectedBranchId, profile!.organization_id),
    enabled: Boolean(profile),
    refetchInterval: 45_000,
  })
}

export function useAttendanceEvents() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["attendance-events", profile?.organization_id, selectedBranchId],
    queryFn: () => listAttendanceEvents(selectedBranchId, profile!.organization_id),
    enabled: Boolean(profile),
    refetchInterval: 45_000,
  })
}

export function useEmployeeDayEvents(employeeId: string | null, dateKey: string) {
  return useQuery({
    queryKey: ["attendance-events", "employee-day", employeeId, dateKey],
    queryFn: () => listEmployeeDayEvents(employeeId!, dateKey),
    enabled: Boolean(employeeId),
    refetchInterval: 45_000,
  })
}

export function useEmployeeDayAllocations(employeeId: string | null, dateKey: string) {
  return useQuery({
    queryKey: ["post-allocations", "employee-day", employeeId, dateKey],
    queryFn: () => listEmployeeDayAllocations(employeeId!, dateKey),
    enabled: Boolean(employeeId),
    refetchInterval: 45_000,
  })
}

export function useOperationalPosts(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 0 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: ["operational-posts", profile?.organization_id, effectiveBranchId],
    queryFn: () => listOperationalPosts(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function usePostAllocations(
  branchId?: string | null,
  activeOnly = true
) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 0 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: [
      "post-allocations",
      profile?.organization_id,
      effectiveBranchId,
      activeOnly,
    ],
    queryFn: () =>
      listPostAllocations(effectiveBranchId, activeOnly, profile!.organization_id),
    enabled: Boolean(profile),
    refetchInterval: 45_000,
  })
}

export function useOperationalBreaks(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 0 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: ["operational-breaks", profile?.organization_id, effectiveBranchId],
    queryFn: () => listOperationalBreaks(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
    retry: 1,
    refetchInterval: 30_000,
  })
}

export function useOperationalBreakSettings(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 0 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: ["operational-break-settings", profile?.organization_id, effectiveBranchId],
    queryFn: () => getOperationalBreakSettings(profile!, effectiveBranchId),
    enabled: Boolean(profile) && Boolean(effectiveBranchId),
    retry: 1,
  })
}

export function useAllocationHistory(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 0 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: ["allocation-history", profile?.organization_id, effectiveBranchId],
    queryFn: () => listAllocationHistory(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useCashMovements(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId =
    arguments.length > 0 ? branchId ?? null : selectedBranchId

  return useQuery({
    queryKey: ["cash-movements", profile?.organization_id, effectiveBranchId],
    queryFn: () => listCashMovements(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
    refetchInterval: 45_000,
  })
}

export function useOperationalQueueSignals(openOnly = true) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: [
      "operational-queue",
      profile?.organization_id,
      selectedBranchId,
      openOnly,
    ],
    queryFn: () =>
      listOperationalQueueSignals(
        selectedBranchId,
        profile!.organization_id,
        openOnly
      ),
    enabled: Boolean(profile),
    refetchInterval: 30_000,
  })
}

export function useCommsPosts() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["comms-posts", profile?.organization_id, selectedBranchId],
    queryFn: () => listCommsPosts(selectedBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useCommsPostComments(postIds: string[]) {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["comms-post-comments", profile?.organization_id, postIds.join(",")],
    queryFn: () => listCommsPostComments(postIds),
    enabled: Boolean(profile) && postIds.length > 0,
  })
}

export function useTrainingItems() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["training-items", profile?.organization_id],
    queryFn: () => listTrainingItems(profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useTrainingProgress() {
  const profile = useRequiredProfile()

  return useQuery({
    queryKey: ["training-progress", profile.organization_id, profile.id],
    queryFn: () => listTrainingProgress(profile),
  })
}

export function useChecklistProcedures() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["checklist-procedures", profile?.organization_id, selectedBranchId],
    queryFn: () => listChecklistProcedures(selectedBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useChecklistRuns(since?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["checklist-runs", profile?.organization_id, selectedBranchId, since],
    queryFn: () => listChecklistRuns(selectedBranchId, since, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useOperationalNotes(
  status?: OperationalNoteStatus | "all",
  limit?: number
) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["operational-notes", profile?.organization_id, selectedBranchId, status, limit],
    queryFn: () =>
      listOperationalNotes(selectedBranchId, status, profile!.organization_id, limit),
    enabled: Boolean(profile),
    placeholderData: (previous) => previous,
  })
}

export function useOperationalForms() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["operational-forms", profile?.organization_id, selectedBranchId],
    queryFn: () => listOperationalForms(selectedBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useOperationalFormResponses() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["operational-form-responses", profile?.organization_id, selectedBranchId],
    queryFn: () =>
      listOperationalFormResponses(selectedBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useLatestAiAgentSnapshot() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["ai-agent-snapshot", profile?.organization_id, selectedBranchId],
    queryFn: () =>
      getLatestAiAgentSnapshot(selectedBranchId ?? null, profile!.organization_id),
    enabled: Boolean(profile),
    refetchInterval: 30_000,
  })
}

export function useAiAgentQueuedActions(openOnly = true) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: [
      "ai-agent-actions",
      profile?.organization_id,
      selectedBranchId,
      openOnly,
    ],
    queryFn: () =>
      listAiAgentQueuedActions(
        selectedBranchId ?? null,
        profile!.organization_id,
        openOnly
      ),
    enabled: Boolean(profile),
    refetchInterval: 30_000,
  })
}

export function useAiAgent() {
  const queryClient = useQueryClient()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useMutation({
    mutationFn: (input?: Partial<AiAgentInput>) =>
      runAiAgent({
        branch_id: input?.branch_id ?? selectedBranchId ?? null,
        intent: input?.intent ?? "analyze",
        target: input?.target ?? null,
        question: input?.question ?? null,
        action: input?.action ?? null,
    }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["ai-agent-snapshot"] })
      await queryClient.invalidateQueries({ queryKey: ["ai-agent-actions"] })

      if (data.action_result.status !== "executed") return

      await queryClient.invalidateQueries({ queryKey: ["post-allocations"] })
      await queryClient.invalidateQueries({ queryKey: ["allocation-history"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-posts"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(data.action_result.title || "Acao executada.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useUpdateAiAgentQueuedActionStatus() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      actionId: string
      status: AiAgentQueuedActionStatus
    }) => updateAiAgentQueuedActionStatus(profile, input.actionId, input.status),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["ai-agent-actions"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      if (variables.status === "dismissed") {
        toast.success("Acao da IA descartada.")
      } else {
        toast.success("Fila da IA atualizada.")
      }
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useAuditLogs() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["audit-logs", profile?.organization_id, selectedBranchId],
    queryFn: () => listAuditLogs(selectedBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useModules() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["modules", profile?.organization_id],
    queryFn: listModules,
    enabled: Boolean(profile),
  })
}

export function useSubscription() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["subscription", profile?.organization_id],
    queryFn: () => getSubscription(profile!.organization_id),
    enabled: Boolean(profile && ["owner", "admin"].includes(profile.role)),
  })
}

export function useOrganizationModules() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["organization-modules", profile?.organization_id],
    queryFn: () => listOrganizationModules(profile!),
    enabled: Boolean(profile),
  })
}

export function useCreateCommsPost() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string | null
      sector_id: string | null
      title: string
      content: string
      pinned: boolean
    }) => createCommsPost(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["comms-posts"] })
      toast.success("Comunicado publicado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useMarkCommsPostRead() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (postId: string) => markCommsPostRead(profile, postId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["comms-posts"] })
      toast.success("Leitura confirmada.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCreateCommsPostComment() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { postId: string; content: string }) =>
      createCommsPostComment(profile, input.postId, input.content),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["comms-post-comments"] })
      toast.success("Comentario publicado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCreateTrainingItem() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      title: string
      type: TrainingType
      content_url: string | null
      duration_minutes: number | null
    }) => createTrainingItem(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["training-items"] })
      toast.success("Treinamento cadastrado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useSetTrainingProgress() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { trainingId: string; completed: boolean }) =>
      setTrainingProgress(profile, input.trainingId, input.completed),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["training-progress"] })
      toast.success("Progresso atualizado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCreateChecklistProcedure() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: ChecklistProcedureInput) =>
      createChecklistProcedure(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["checklist-procedures"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Procedimento cadastrado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useUpdateChecklistProcedure() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { procedureId: string; checklist: ChecklistProcedureInput }) =>
      updateChecklistProcedure(profile, input.procedureId, input.checklist),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["checklist-procedures"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Procedimento atualizado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useDeleteChecklistProcedure() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (procedureId: string) => deleteChecklistProcedure(profile, procedureId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["checklist-procedures"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Procedimento excluido.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCompleteChecklistRun() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      procedure_id: string
      branch_id: string | null
      checked_items: string[]
      item_results?: {
        item: string
        checked: boolean
        evidence: string | null
        occurrence: string | null
      }[]
      evidence_notes?: string | null
      occurrence_notes?: string | null
      notes: string | null
    }) => completeChecklistRun(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["checklist-runs"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Checklist concluido.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useApproveChecklistRun() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      run_id: string
      approval_status: Extract<ChecklistApprovalStatus, "approved" | "rejected">
      rejected_reason?: string | null
    }) => approveChecklistRun(profile, input),
    onSuccess: async (_, input) => {
      await queryClient.invalidateQueries({ queryKey: ["checklist-runs"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(
        input.approval_status === "approved"
          ? "Checklist aprovado."
          : "Checklist reprovado."
      )
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

/** Quadro de anotações de uma filial (não arquivadas). Atualiza sozinho a cada 45 s. */
export function useNotesBoard(branchId: string | null) {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["operational-notes", "board", profile?.organization_id, branchId],
    queryFn: () => listNotesBoard(branchId!, profile!.organization_id),
    enabled: Boolean(profile && branchId),
    refetchInterval: 45_000,
  })
}

/** Arquivadas de uma filial, em páginas; só busca quando a coluna está aberta. */
export function useArchivedNotes(branchId: string | null, limit: number, enabled: boolean) {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["operational-notes", "archived", profile?.organization_id, branchId, limit],
    queryFn: () => listOperationalNotes(branchId, "archived", profile!.organization_id, limit),
    enabled: Boolean(profile && branchId && enabled),
    placeholderData: (previous) => previous,
  })
}

export function useCreateOperationalNote() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: OperationalNoteInput) => createOperationalNote(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-notes"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Anotação registrada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateOperationalNote() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      noteId: string
      values: Partial<OperationalNoteInput & { active: boolean }>
    }) => updateOperationalNote(profile, input.noteId, input.values),
    // Move o cartão na hora; se o banco recusar, volta ao estado anterior.
    onMutate: async ({ noteId, values }) => {
      await queryClient.cancelQueries({ queryKey: ["operational-notes"] })
      const snapshots = queryClient.getQueriesData<OperationalNote[]>({
        queryKey: ["operational-notes"],
      })
      if (values.status) {
        for (const [key, data] of snapshots) {
          if (!data) continue
          queryClient.setQueryData<OperationalNote[]>(
            key,
            data.map((note) =>
              note.id === noteId ? { ...note, status: values.status! } : note
            )
          )
        }
      }
      return { snapshots }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-notes"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Anotação atualizada.")
    },
    onError: (error, _input, context) => {
      for (const [key, data] of context?.snapshots ?? []) queryClient.setQueryData(key, data)
      toast.error(error.message)
    },
  })
}

export function useDeleteOperationalNote() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (noteId: string) => deleteOperationalNote(profile, noteId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-notes"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Anotação excluída.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCreateOperationalForm() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: OperationalFormInput) => createOperationalForm(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-forms"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Formulário criado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateOperationalForm() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      formId: string
      values: Partial<OperationalFormInput & { active: boolean }>
      renamedQuestions?: Record<string, string>
    }) => updateOperationalForm(profile, input.formId, input.values, input.renamedQuestions),
    onSuccess: async (_data, input) => {
      await queryClient.invalidateQueries({ queryKey: ["operational-forms"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-form-responses"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(input.values.active === false ? "Formulário desativado." : "Formulário atualizado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useSubmitOperationalFormResponse() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: OperationalFormResponseInput) =>
      submitOperationalFormResponse(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-form-responses"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Formulário enviado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCreateBranch() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      name: string
      city: string | null
      state: string | null
      address: string | null
    }) => createBranch(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["branches"] })
      toast.success("Filial criada com sucesso.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCreateSector() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string
      name: string
      description: string | null
    }) => createSector(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sectors"] })
      toast.success("Setor criado com sucesso.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useUpdateEmployee() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      employeeId: string
      values: {
        active?: boolean
        branch_id?: string
        sector_id?: string | null
        name?: string
        role?: string | null
        phone?: string | null
        document?: string | null
        notes?: string | null
        pos_password?: string | null
      }
    }) => updateEmployee(profile, input.employeeId, input.values),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] })
      await queryClient.invalidateQueries({ queryKey: ["employees-all"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      if (variables.values.active === false) {
        toast.success("Colaborador desativado.")
      } else if (variables.values.active === true) {
        toast.success("Colaborador ativado.")
      } else {
        toast.success("Colaborador atualizado com sucesso.")
      }
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useDeactivateEmployees() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (employeeIds: string[]) => deactivateEmployees(profile, employeeIds),
    onSuccess: async (employees) => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] })
      await queryClient.invalidateQueries({ queryKey: ["employees-all"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      if (employees.length > 0) {
        toast.success(`${employees.length} colaborador(es) excluido(s).`)
      } else {
        toast.success("Nenhum colaborador ativo para excluir.")
      }
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useDeleteEmployees() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (employeeIds: string[]) => deleteEmployees(profile, employeeIds),
    onSuccess: (_, employeeIds) => {
      void queryClient.invalidateQueries({ queryKey: ["employees"] })
      void queryClient.invalidateQueries({ queryKey: ["employees-all"] })
      toast.success(`${employeeIds.length} colaborador(es) excluido(s).`)
    },
    onError: (error) => {
      // pode ter havido exclusão parcial
      void queryClient.invalidateQueries({ queryKey: ["employees"] })
      void queryClient.invalidateQueries({ queryKey: ["employees-all"] })
      toast.error(error.message)
    },
  })
}

export function useCreateSchedule() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string
      employee_id: string
      work_date: string
      start_time: string | null
      break_start: string | null
      break_end: string | null
      end_time: string | null
      status: ScheduleStatus
      notes: string | null
    }) => createSchedule(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Escala cadastrada com sucesso.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useApplyScheduleChanges() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: Parameters<typeof applyScheduleChanges>[1]) =>
      applyScheduleChanges(profile, input),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(`${result.created} escala(s) criada(s), ${result.updated} atualizada(s).`)
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useUpdateSchedule() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      scheduleId: string
      values: {
        start_time?: string | null
        break_start?: string | null
        break_end?: string | null
        end_time?: string | null
        status?: ScheduleStatus
        notes?: string | null
      }
    }) => updateSchedule(profile, input.scheduleId, input.values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Escala atualizada com sucesso.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useDeleteSchedule() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (scheduleId: string) => deleteSchedule(profile, scheduleId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Escala removida.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCreateOperationalPost() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string
      sector_id: string | null
      name: string
      type: OperationalPostType
      active?: boolean
    }) => createOperationalPost(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-posts"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Posto operacional criado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useUpdateOperationalPost() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      postId: string
      values: Partial<
        Pick<OperationalPost, "name" | "type" | "sector_id" | "active">
      >
    }) => updateOperationalPost(profile, input.postId, input.values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-posts"] })
      await queryClient.invalidateQueries({ queryKey: ["post-allocations"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Posto operacional atualizado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useToggleOperationalPost() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { postId: string; active: boolean }) =>
      toggleOperationalPost(profile, input.postId, input.active),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["operational-posts"] })
      await queryClient.invalidateQueries({ queryKey: ["post-allocations"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(variables.active ? "Posto ativado." : "Posto desativado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useAllocatePost() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      post_id: string
      employee_id: string
      schedule_id?: string | null
      notes?: string | null
      started_at?: string | null
    }) => allocatePost(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["post-allocations"] })
      await queryClient.invalidateQueries({ queryKey: ["allocation-history"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-posts"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Colaborador alocado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useTransferPostAllocation() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      allocation_id: string
      next_employee_id: string
      next_schedule_id?: string | null
      notes?: string | null
    }) => transferPostAllocation(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["post-allocations"] })
      await queryClient.invalidateQueries({ queryKey: ["allocation-history"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Troca confirmada.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useAdjustPostAllocationStart() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      allocation_id: string
      branch_id: string
      started_at: string
      previous_started_at: string
    }) => adjustPostAllocationStart(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["post-allocations"] })
      await queryClient.invalidateQueries({ queryKey: ["allocation-history"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      toast.success("Horário no posto corrigido.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useFinalizePostAllocation() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      allocation_id: string
      notes?: string | null
      ended_at?: string | null
    }) => finalizePostAllocation(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["post-allocations"] })
      await queryClient.invalidateQueries({ queryKey: ["allocation-history"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Alocacao finalizada.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useReleaseEmployeeBreak() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: OperationalBreakReleaseInput) => releaseEmployeeBreak(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-breaks"] })
      await queryClient.invalidateQueries({ queryKey: ["post-allocations"] })
      await queryClient.invalidateQueries({ queryKey: ["allocation-history"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-posts"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Liberacao registrada.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useStartBreakWithoutPost() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: { schedule_id: string; started_at?: string | null; notes?: string | null }) =>
      startBreakWithoutPost(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-breaks"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Intervalo registrado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useReturnEmployeeBreak() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: { break_id: string; notes?: string | null }) =>
      returnEmployeeBreak(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-breaks"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Retorno confirmado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCancelEmployeeBreak() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: { break_id: string; notes?: string | null }) =>
      cancelEmployeeBreak(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-breaks"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Liberacao cancelada.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useRescheduleEmployeeBreak() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: { break_id: string; minutes?: number; notes?: string | null }) =>
      rescheduleEmployeeBreak(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-breaks"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Liberacao reagendada.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useRegisterEmployeeBreakDelay() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: { break_id: string; notes?: string | null }) =>
      registerEmployeeBreakDelay(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-breaks"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Atraso registrado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useConfirmCashMovement() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      allocation_id: string
      movement_type: CashMovementType
      notes?: string | null
    }) => confirmCashMovement(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["cash-movements"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Movimento confirmado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCreateOperationalQueueSignal() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: OperationalQueueInput) =>
      createOperationalQueueSignal(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-queue"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["ai-agent-snapshot"] })
      toast.success("Sinal operacional registrado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useResolveOperationalQueueSignal() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { signalId: string; status?: "resolved" | "cancelled" }) =>
      resolveOperationalQueueSignal(profile, input.signalId, input.status ?? "resolved"),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-queue"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["ai-agent-snapshot"] })
      toast.success("Sinal operacional atualizado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useSetOperationalFlowStatus() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string
      employee_id: string
      schedule_id: string
      status: OperationalStatus
      priority_level: number
      notes: string
    }) => setOperationalFlowStatus(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["ai-agent-snapshot"] })
      toast.success("Fluxo operacional atualizado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useSetupSegmentDefaults() {
  const queryClient = useQueryClient()
  useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string
      sector_names: string[]
      post_definitions: Array<{ name: string; type: string; sector_name: string }>
    }) => setupSegmentDefaults(input),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["sectors"] })
      await queryClient.invalidateQueries({ queryKey: ["operational-posts"] })
      await queryClient.invalidateQueries({ queryKey: ["post-allocations"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      toast.success(
        `Configuracao aplicada: ${data.sectors_created} setor(es) e ${data.posts_created} posto(s) criados.`
      )
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCloseOrphanOperationalStatus() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (status: { id: string; branch_id: string; current_status: string }) =>
      closeOrphanOperationalStatus(profile, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
    },
  })
}

export function useRecordOperationalEvent() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string
      employee_id: string
      schedule_id: string
      event_type: AttendanceEventType
      delay_minutes?: number
      notes?: string | null
      silent?: boolean
    }) => recordOperationalEvent(profile, input),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      if (!variables.silent) {
        toast.success(eventLabel[variables.event_type] ?? "Evento registrado.")
      }
    },
    onError: (error) => {
      toast.error(friendlyOperationalActionError(error.message))
    },
  })
}

async function invalidateAttendanceQueries(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of [
    "schedules",
    "operational-status",
    "operational-breaks",
    "attendance-events",
    "post-allocations",
    "report-events",
    "audit-logs",
    "dashboard",
    "schedule-records",
  ]) {
    await queryClient.invalidateQueries({ queryKey: [key] })
  }
}

/** Confirma no horário da escala o que ninguém registrou; os totais voltam para quem chamou. */
export function useReconcileSchedulesByScale() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: reconcileSchedulesByScale,
    onSuccess: async (result) => {
      if (result.arrivals + result.breaks + result.returns + result.exits > 0) {
        await invalidateAttendanceQueries(queryClient)
      }
    },
  })
}

export function useCorrectScheduleAttendance() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: correctScheduleAttendance,
    onSuccess: async () => {
      await invalidateAttendanceQueries(queryClient)
      toast.success("Conferência salva.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useScheduleRecords(scheduleIds: string[]) {
  const { profile } = useAuth()
  const key = scheduleIds.slice().sort().join(",")

  return useQuery({
    queryKey: ["schedule-records", key],
    queryFn: () => listScheduleRecords(scheduleIds),
    enabled: Boolean(profile) && scheduleIds.length > 0,
  })
}

export function useRecordBreakAlreadyDone() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string
      employee_id: string
      schedule_id: string
      notes?: string | null
    }) => recordBreakAlreadyDone(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["operational-status"] })
      await queryClient.invalidateQueries({ queryKey: ["attendance-events"] })
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      toast.success("Intervalo marcado como feito.")
    },
    onError: (error) => {
      toast.error(friendlyOperationalActionError(error.message))
    },
  })
}

export function useUpdateOrganization() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      name: string
      trade_name: string | null
      document: string | null
    }) => updateOrganization(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["organization"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Dados da empresa atualizados.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useSetRetailSalesMode() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (mode: SalesMode) => setRetailSalesMode(mode),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["organization"] })
      await queryClient.invalidateQueries({ queryKey: ["price-tables"] })
      toast.success("Modo de venda salvo.")
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível salvar o modo de venda."),
  })
}

export function useSetMinSalesOrder() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (amount: number | null) => setMinSalesOrder(amount),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["organization"] })
      toast.success("Pedido mínimo salvo.")
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível salvar o pedido mínimo."),
  })
}

export function useUpdateOrganizationPlan() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (plan: SubscriptionPlan) => updateOrganizationPlan(plan),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["organization"] })
      await queryClient.invalidateQueries({ queryKey: ["subscription"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Plano da organizacao atualizado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useUpdateCurrentUserProfile() {
  const queryClient = useQueryClient()
  const { refreshProfile } = useAuth()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      name: string
      email: string
      branch_id: string | null
    }) => updateCurrentUserProfile(profile, input),
    onSuccess: async () => {
      await refreshProfile()
      await queryClient.invalidateQueries({ queryKey: ["user-profiles"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Seu perfil foi atualizado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useUpdateCurrentUserPassword() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (password: string) => updateCurrentUserPassword(profile, password),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Senha atualizada com sucesso.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useSaveOperationalSettings() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string | null
      mode: BusinessSegment
      late_tolerance_minutes: number
      break_tolerance_minutes: number
      require_cashier_cash_count: boolean
      require_coverage_before_break: boolean
      block_break_on_peak_hours: boolean
      require_responsible_presence: boolean
      queue_attention_threshold: number
      queue_critical_threshold: number
      cash_count_alert_amount: number
      coffee_break_enabled: boolean
      coffee_break_duration_minutes: number
      coffee_window_start: string | null
      coffee_window_end: string | null
      coffee_order: "inverse" | "same" | "none"
      peak_windows?: string | null
    }) => saveOperationalSettings(profile, input),
    onSuccess: async (settings: OperationalSettings) => {
      await queryClient.invalidateQueries({ queryKey: ["operational-settings"] })
      await queryClient.invalidateQueries({ queryKey: ["organization"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(
        settings.branch_id
          ? "Modo operacional da filial salvo."
          : "Modo operacional da organizacao salvo."
      )
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useAllEmployees() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["employees-all", profile?.organization_id],
    queryFn: () => listEmployees(null, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useAllAuditLogs() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["audit-logs-all", profile?.organization_id, selectedBranchId],
    queryFn: () => listAllAuditLogs(selectedBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useReportEvents(range?: { from: string; to: string }) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)

  return useQuery({
    queryKey: ["report-events", profile?.organization_id, selectedBranchId, range?.from, range?.to],
    queryFn: () => listReportEvents(selectedBranchId, profile!.organization_id, range),
    enabled: Boolean(profile),
    placeholderData: (previous) => previous,
  })
}

export function useUpdateBranch() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      branchId: string
      values: Pick<Branch, "name" | "city" | "state" | "address">
    }) => updateBranch(input.branchId, input.values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["branches"] })
      toast.success("Filial atualizada com sucesso.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useToggleBranchActive() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { branchId: string; active: boolean }) =>
      toggleBranchActive(profile, input.branchId, input.active),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["branches"] })
      toast.success(variables.active ? "Filial ativada." : "Filial desativada.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useDeleteEmptyBranch() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (branchId: string) => deleteEmptyBranch(branchId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["branches"] }),
        queryClient.invalidateQueries({ queryKey: ["sectors"] }),
      ])
      toast.success("Filial excluída. Nenhum registro vinculado foi removido.")
    },
    onError: (error) => toast.error(error.message),
  })
}

export function useUpdateSector() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      sectorId: string
      values: { name: string; description: string | null }
    }) => updateSector(input.sectorId, input.values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sectors"] })
      toast.success("Setor atualizado com sucesso.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useToggleSectorActive() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { sectorId: string; active: boolean }) =>
      toggleSectorActive(input.sectorId, input.active),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["sectors"] })
      toast.success(variables.active ? "Setor ativado." : "Setor desativado.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useUserProfiles() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["user-profiles", profile?.organization_id],
    queryFn: () => listUserProfiles(profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useUpdateUserRole() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      profileId: string
      role: UserProfile["role"]
      custom_permissions: string[] | null
    }) => updateUserRole(input.profileId, input.role, input.custom_permissions),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["user-profiles"] })
      toast.success("Permissões atualizadas com sucesso.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCopySchedules() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      sourceDate: string
      targetDate: string
      branchId?: string | null
    }) =>
      copySchedulesFromDate(
        profile,
        input.sourceDate,
        input.targetDate,
        input.branchId
      ),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(`${data.length} escala(s) copiada(s) com sucesso.`)
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCreateEmployee() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string
      sector_id: string | null
      name: string
      role: string | null
      phone: string | null
      document: string | null
      notes: string | null
      pos_password?: string | null
    }) => createEmployee(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] })
      await queryClient.invalidateQueries({ queryKey: ["employees-all"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Colaborador cadastrado com sucesso.")
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useImportEmployees() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation<BulkImportResult, Error, EmployeeImportInput[]>({
    mutationFn: (rows) => importEmployees(profile, rows),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] })
      await queryClient.invalidateQueries({ queryKey: ["employees-all"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(
        `${result.created} colaborador(es) importado(s). ${result.skipped} ignorado(s).`
      )
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useImportSchedules() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation<BulkImportResult, Error, ScheduleImportInput[]>({
    mutationFn: (rows) => importSchedules(profile, rows),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["schedules"] })
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(
        `${result.created} escala(s) importada(s). ${result.skipped} ignorada(s).`
      )
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useSetUserActive() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { profileId: string; active: boolean }) =>
      setUserActive(input.profileId, input.active),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["user-profiles"] })
      toast.success(variables.active ? "Usuário ativado." : "Usuário desativado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useSetUserBranch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { profileId: string; branchId: string | null }) =>
      setUserBranch(input.profileId, input.branchId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["user-profiles"] })
      toast.success("Filial atualizada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useRemoveUserFromOrg() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (profileId: string) => removeUserFromOrg(profileId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["user-profiles"] })
      toast.success("Usuário removido da organização.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useInvitations() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ["invitations", profile?.organization_id],
    queryFn: () => listInvitations(profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useCreateInvitation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { email: string; role: Invitation["role"]; branch_id: string | null }) =>
      createInvitation(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["invitations"] })
      toast.success("Convite registrado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCancelInvitation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (invitationId: string) => cancelInvitation(invitationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["invitations"] })
      toast.success("Convite cancelado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

// ── Ostrian POS hooks ────────────────────────────────────────────────────────────

export function useProducts(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId = arguments.length > 0 ? branchId ?? null : selectedBranchId
  return useQuery({
    queryKey: ["pos-products", profile?.organization_id, effectiveBranchId],
    queryFn: () => listProducts(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useProductCategories(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId = arguments.length > 0 ? branchId ?? null : selectedBranchId
  return useQuery({
    queryKey: ["pos-categories", profile?.organization_id, effectiveBranchId],
    queryFn: () => listProductCategories(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useProductVariants() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ["pos-product-variants", profile?.organization_id],
    queryFn: () => listProductVariants(profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useProductionOrders(date?: string | null, status?: ProductionOrderStatus | "all") {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  return useQuery({
    queryKey: ["production-orders", profile?.organization_id, selectedBranchId, date, status],
    queryFn: () =>
      listProductionOrders(selectedBranchId, date, status, profile!.organization_id),
    enabled: Boolean(profile),
    refetchInterval: 30_000,
  })
}

export function useCurrentCashSession(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId = (arguments.length > 0 ? branchId ?? null : selectedBranchId) ?? ""
  return useQuery({
    queryKey: ["pos-current-session", profile?.organization_id, effectiveBranchId],
    queryFn: () => getCurrentCashSession(effectiveBranchId),
    enabled: Boolean(profile) && Boolean(effectiveBranchId),
    refetchInterval: 30_000,
  })
}

export function useCashSessions(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId = arguments.length > 0 ? branchId ?? null : selectedBranchId
  return useQuery({
    queryKey: ["pos-sessions", profile?.organization_id, effectiveBranchId],
    queryFn: () => listCashSessions(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
    refetchInterval: 30_000,
  })
}

export function usePosCashMovements(sessionId: string | null | undefined) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ["pos-cash-movements", sessionId],
    queryFn: () => listPosCashMovements(sessionId!),
    enabled: Boolean(profile) && Boolean(sessionId),
  })
}

export function useSales(branchId?: string | null, date?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId = arguments.length > 0 ? branchId ?? null : selectedBranchId
  return useQuery({
    queryKey: ["pos-sales", profile?.organization_id, effectiveBranchId, date],
    queryFn: () => listSales(effectiveBranchId, date, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useSaleItems(saleId: string | null | undefined) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ["pos-sale-items", saleId],
    queryFn: () => listSaleItems(saleId!),
    enabled: Boolean(profile) && Boolean(saleId),
  })
}

export function useSalePayments(saleId: string | null | undefined) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ["pos-sale-payments", saleId],
    queryFn: () => listSalePayments(saleId!),
    enabled: Boolean(profile) && Boolean(saleId),
  })
}

export function useFiscalDocuments(branchId?: string | null, date?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId = arguments.length > 0 ? branchId ?? null : selectedBranchId
  return useQuery({
    queryKey: ["fiscal-documents", profile?.organization_id, effectiveBranchId, date],
    queryFn: () => listFiscalDocuments(effectiveBranchId, date, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useCreateFiscalDocument() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      sale_id: string
      doc_type: FiscalDocumentType
      series: string
      notes: string | null
    }) => createFiscalDocumentFromSale(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["fiscal-documents"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      toast.success("Documento fiscal local gerado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCancelFiscalDocument() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { documentId: string; reason: string | null }) =>
      cancelFiscalDocument(profile, input.documentId, input.reason),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["fiscal-documents"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Documento fiscal local cancelado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useDeliveryOrders(branchId?: string | null) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId = arguments.length > 0 ? branchId ?? null : selectedBranchId
  return useQuery({
    queryKey: ["delivery-orders", profile?.organization_id, effectiveBranchId],
    queryFn: () => listDeliveryOrders(effectiveBranchId, profile!.organization_id),
    enabled: Boolean(profile),
    refetchInterval: 45_000,
  })
}

export function useCustomers(
  branchId?: string | null,
  options: { optional?: boolean } = {}
) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const effectiveBranchId = branchId === undefined ? selectedBranchId : branchId
  return useQuery({
    queryKey: ["customers", profile?.organization_id, effectiveBranchId, options.optional],
    queryFn: () => listCustomers(effectiveBranchId, options, profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useCreateCustomer() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: CustomerInput) => createCustomer(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Cliente cadastrado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateCustomer() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: {
      customerId: string
      values: Partial<CustomerInput>
    }) => updateCustomer(profile, input.customerId, input.values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] })
      await queryClient.invalidateQueries({ queryKey: ["delivery-orders"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Cliente atualizado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useDeleteCustomer() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (customerId: string) => deleteCustomer(profile, customerId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] })
      await queryClient.invalidateQueries({ queryKey: ["delivery-orders"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Cliente excluido.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCreateProduct() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: ProductInput) => createProduct(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      toast.success("Produto cadastrado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateProduct() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: { productId: string; values: Partial<ProductInput & { active: boolean }> }) =>
      updateProduct(profile, input.productId, input.values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      toast.success("Produto atualizado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useDeleteProduct() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (productId: string) => deleteProduct(profile, productId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-product-variants"] })
      toast.success("Produto excluido.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useImportProductCatalog() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation<
    BulkImportResult,
    Error,
    { rows: ProductCatalogImportInput[]; options: ProductCatalogImportOptions }
  >({
    mutationFn: (input) => importProductCatalog(profile, input.rows, input.options),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["pos-categories"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-product-variants"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success(
        `${result.created} item(ns) criado(s). ${result.updated ?? 0} atualizado(s). ${result.skipped} ignorado(s).`
      )
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCreateProductCategory() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: ProductCategoryInput) => createProductCategory(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-categories"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      toast.success("Categoria cadastrada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateProductCategory() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: {
      categoryId: string
      values: Partial<ProductCategoryInput & { active: boolean }>
    }) => updateProductCategory(profile, input.categoryId, input.values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-categories"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      toast.success("Categoria atualizada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useDeleteProductCategory() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation<
    DeleteProductCategoryResult,
    Error,
    { categoryId: string; deleteLinkedProducts?: boolean }
  >({
    mutationFn: (input) =>
      deleteProductCategory(profile, input.categoryId, {
        deleteLinkedProducts: input.deleteLinkedProducts,
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["pos-categories"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-product-variants"] })
      toast.success(
        result.deleted_products > 0
          ? `Categoria excluida com ${result.deleted_products} produto(s).`
          : "Categoria excluida."
      )
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCreateProductVariant() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: ProductVariantInput) => createProductVariant(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-product-variants"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      toast.success("Variacao cadastrada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateProductVariant() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: {
      variantId: string
      values: Partial<ProductVariantInput & { active: boolean }>
    }) => updateProductVariant(profile, input.variantId, input.values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-product-variants"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      toast.success("Variacao atualizada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useDeleteProductVariant() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (variantId: string) => deleteProductVariant(profile, variantId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-product-variants"] })
      toast.success("Variacao excluida.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCreateProductionOrder() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: ProductionOrderInput) => createProductionOrder(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["production-orders"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Pedido de producao criado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateProductionOrderStatus() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: { orderId: string; status: ProductionOrderStatus }) =>
      updateProductionOrderStatus(profile, input.orderId, input.status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["production-orders"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Pedido atualizado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useDeleteProductionOrder() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (orderId: string) => deleteProductionOrder(profile, orderId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["production-orders"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Pedido excluido.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCreateDeliveryOrder() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: DeliveryOrderInput) => createDeliveryOrder(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["delivery-orders"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Entrega cadastrada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateDeliveryOrder() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (input: {
      deliveryId: string
      values: Partial<DeliveryOrderInput>
    }) => updateDeliveryOrder(profile, input.deliveryId, input.values),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["delivery-orders"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      if (variables.values.status === "delivered") {
        toast.success("Entrega concluida.")
      } else if (variables.values.status === "cancelled") {
        toast.success("Entrega cancelada.")
      } else {
        toast.success("Entrega atualizada.")
      }
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useDeleteDeliveryOrder() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()
  return useMutation({
    mutationFn: (deliveryId: string) => deleteDeliveryOrder(profile, deliveryId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["delivery-orders"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs-all"] })
      toast.success("Entrega excluida.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useOpenCashSession() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      branch_id: string
      post_id: string | null
      employee_id: string | null
      initial_amount: number
      notes: string | null
    }) => openCashSession(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-current-session"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-sessions"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      toast.success("Caixa aberto.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCloseCashSession() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { session_id: string; final_amount: number; notes: string | null }) =>
      closeCashSession(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-current-session"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-sessions"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      toast.success("Caixa fechado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useLogPosSaleCancellation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ profile, ...input }: Parameters<typeof logPosSaleCancellation>[1] & { profile: UserProfile }) =>
      logPosSaleCancellation(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
    },
  })
}

export function useCompleteSale() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CompleteSaleInput) => completeSale(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-sales"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-current-session"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-sessions"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-cash-movements"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-products"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-product-variants"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      toast.success("Venda finalizada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useVerifyPosOperator() {
  return useMutation({
    mutationFn: (input: {
      session_id: string
      employee_id: string
      password: string
    }) => verifyPosOperator(input),
    onError: (error) => {
      toast.error(error.message)
    },
  })
}

export function useCreatePosCashMovement() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      session_id: string
      movement_type: PosCashMovementType
      amount: number
      notes: string | null
    }) => createPosCashMovement(input),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["pos-cash-movements"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-current-session"] })
      await queryClient.invalidateQueries({ queryKey: ["pos-sessions"] })
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] })
      const labels: Record<string, string> = {
        sangria: "Sangria registrada.",
        cash_in: "Entrada registrada.",
        cash_out: "Saída registrada.",
        change_reinforcement: "Reforço de troco registrado.",
        adjustment: "Ajuste registrado.",
      }
      toast.success(labels[variables.movement_type] ?? "Movimento registrado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

// suppress unused import warning
void (undefined as unknown as PaymentMethod)

// ---- Troca de moedas ----

export function useCoinRates() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["coin-rates", profile?.organization_id],
    queryFn: () => getCoinRates(profile!.organization_id),
    enabled: Boolean(profile),
  })
}

export function useSaveCoinRates() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (rates: CoinRates) => saveCoinRates(profile, rates),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["coin-rates"] })
      toast.success("Percentuais salvos.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCoinExchanges(dateKey: string) {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["coin-exchanges", profile?.organization_id, dateKey],
    queryFn: () => listCoinExchanges(profile!.organization_id, dateKey),
    enabled: Boolean(profile),
    retry: 1,
  })
}

export function useCreateCoinExchange() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      branch_id: string | null
      customer_name?: string | null
      customer_phone?: string | null
      deposit_id?: string | null
      fiscal_name?: string | null
      notes?: string | null
      result: CoinExchangeResult
    }) => createCoinExchange(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["coin-exchanges"] })
      toast.success("Troca registrada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

// ---- Moedas deixadas para troca ----

export function useCoinDeposits(onlyPending: boolean) {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["coin-deposits", profile?.organization_id, onlyPending],
    queryFn: () => listCoinDeposits(profile!.organization_id, onlyPending),
    enabled: Boolean(profile),
    retry: 1,
  })
}

export function useCreateCoinDeposit() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      id: string
      branch_id: string | null
      customer_name: string
      customer_phone?: string | null
      left_at: string
      estimated_cents: number
      fiscal_name?: string | null
      notes?: string | null
    }) => createCoinDeposit(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["coin-deposits"] })
      toast.success("Recebimento registrado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateCoinDepositStatus() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { id: string; status: Exclude<CoinDepositStatus, "pendente"> }) =>
      updateCoinDepositStatus(profile, input),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["coin-deposits"] })
      toast.success(variables.status === "concluida" ? "Troca marcada como concluída." : "Recebimento cancelado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

// ---- Descontos no caixa ----

export function useCashierDiscounts(dateKey: string) {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["cashier-discounts", profile?.organization_id, dateKey],
    queryFn: () => listCashierDiscounts(profile!.organization_id, dateKey),
    enabled: Boolean(profile),
    retry: 1,
  })
}

export function useCancelCashierDiscount() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { id: string; reason: string }) => cancelCashierDiscount(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["cashier-discounts"] })
      toast.success("Desconto cancelado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useCreateCashierDiscount() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: {
      id: string
      branch_id: string | null
      product_id?: string | null
      product_name: string
      product_code?: string | null
      quantity: number
      system_price_cents: number
      sale_price_cents: number
      discount_cents: number
      reason: DiscountReason
      reason_description?: string | null
      fiscal_name?: string | null
      pdv?: string | null
      operator_name?: string | null
    }) => createCashierDiscount(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["cashier-discounts"] })
      toast.success("Desconto registrado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

// ---- Encomendas de clientes ----

export function useCustomerOrders() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["customer-orders", profile?.organization_id],
    queryFn: () => listCustomerOrders(profile!.organization_id),
    enabled: Boolean(profile),
    retry: 1,
  })
}

export function useCreateCustomerOrder() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: CustomerOrderInput & { id: string }) => createCustomerOrder(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["customer-orders"] })
      toast.success("Encomenda registrada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateCustomerOrder() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: CustomerOrderInput & { id: string }) => updateCustomerOrder(profile, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["customer-orders"] })
      toast.success("Encomenda atualizada.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

const ORDER_STATUS_TOAST: Record<CustomerOrderStatus, string> = {
  pendente: "Encomenda reaberta.",
  pronta: "Encomenda marcada como pronta.",
  retirada: "Encomenda marcada como retirada.",
  cancelada: "Encomenda cancelada.",
}

export function useUpdateCustomerOrderStatus() {
  const queryClient = useQueryClient()
  const profile = useRequiredProfile()

  return useMutation({
    mutationFn: (input: { id: string; status: CustomerOrderStatus }) =>
      updateCustomerOrderStatus(profile, input),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["customer-orders"] })
      toast.success(ORDER_STATUS_TOAST[variables.status])
    },
    onError: (error) => { toast.error(error.message) },
  })
}

// ---- Fiscais (acesso por código e senha) ----

export function useStaffStoreCode() {
  const { profile } = useAuth()

  return useQuery({
    queryKey: ["staff-store", profile?.organization_id],
    queryFn: getStaffStoreCode,
    enabled: Boolean(profile),
    retry: 1,
    staleTime: Infinity,
  })
}

export function useCreateStaffMember() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: createStaffMember,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["user-profiles"] })
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useUpdateStaffProfile() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      profileId: string
      name: string
      job_title: string
      branch_id: string | null
      permissions: string[]
    }) => updateStaffProfile(input.profileId, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["user-profiles"] })
      toast.success("Acesso atualizado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useSetStaffPassword() {
  return useMutation({
    mutationFn: (input: { profileId: string; password: string }) =>
      setStaffPassword(input.profileId, input.password),
    onSuccess: () => { toast.success("Senha alterada. Passe a nova senha ao fiscal.") },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useSetStaffActive() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { profileId: string; active: boolean }) =>
      setStaffActive(input.profileId, input.active),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["user-profiles"] })
      toast.success(variables.active ? "Acesso liberado." : "Acesso bloqueado.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}

export function useRemoveStaffMember() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: removeStaffMember,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["user-profiles"] })
      toast.success("Fiscal removido.")
    },
    onError: (error) => { toast.error(error.message) },
  })
}
