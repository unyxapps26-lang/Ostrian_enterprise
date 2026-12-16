import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import {
  deleteAnnouncement,
  getOrganizationDetail,
  getPlatformAudit,
  getPlatformFinance,
  getPlatformLive,
  getPlatformOverview,
  getPlatformReports,
  listAnnouncements,
  saveAnnouncement,
  setOrganizationSegment,
  type AnnouncementInput,
} from "@/services/platformApi"

export function usePlatformOverview(enabled = true) {
  return useQuery({
    queryKey: ["platform-overview"],
    queryFn: getPlatformOverview,
    enabled,
    refetchInterval: 60_000,
  })
}

export function usePlatformLive(enabled = true) {
  return useQuery({
    queryKey: ["platform-live"],
    queryFn: getPlatformLive,
    enabled,
    refetchInterval: 20_000,
  })
}

export function usePlatformFinance(enabled = true) {
  return useQuery({ queryKey: ["platform-finance"], queryFn: getPlatformFinance, enabled })
}

export function usePlatformReports(enabled = true) {
  return useQuery({ queryKey: ["platform-reports"], queryFn: getPlatformReports, enabled })
}

export function usePlatformAudit(enabled = true) {
  return useQuery({ queryKey: ["platform-audit"], queryFn: () => getPlatformAudit(), enabled })
}

export function useOrganizationDetail(orgId: string | null) {
  return useQuery({
    queryKey: ["platform-org-detail", orgId],
    queryFn: () => getOrganizationDetail(orgId as string),
    enabled: Boolean(orgId),
  })
}

/** Comunicados: a equipe Ostrian vê todos; o cliente vê só os que estão no ar. */
export function useAnnouncements() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ["platform-announcements", profile?.auth_user_id],
    queryFn: listAnnouncements,
    enabled: Boolean(profile),
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
  })
}

export function useSaveAnnouncement() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: AnnouncementInput & { id?: string }) => saveAnnouncement(input),
    onSuccess: async (_, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["platform-announcements"] }),
        queryClient.invalidateQueries({ queryKey: ["platform-audit"] }),
      ])
      toast.success(input.id ? "Comunicado atualizado." : "Comunicado publicado.")
    },
    onError: (error) => toast.error(error.message),
  })
}

export function useDeleteAnnouncement() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteAnnouncement(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["platform-announcements"] }),
        queryClient.invalidateQueries({ queryKey: ["platform-audit"] }),
      ])
      toast.success("Comunicado excluído.")
    },
    onError: (error) => toast.error(error.message),
  })
}

export function useAdminSetSegment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { orgId: string; segment: string; note?: string }) =>
      setOrganizationSegment(input.orgId, input.segment, input.note),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["platform-org-detail"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-organizations"] }),
        queryClient.invalidateQueries({ queryKey: ["platform-audit"] }),
        queryClient.invalidateQueries({ queryKey: ["organization"] }),
        queryClient.invalidateQueries({ queryKey: ["operational-settings"] }),
      ])
      toast.success("Segmento alterado.")
    },
    onError: (error) => toast.error(error.message),
  })
}
