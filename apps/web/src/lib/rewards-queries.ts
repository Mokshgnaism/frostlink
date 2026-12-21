// Home's numbers per role, helpers who pay, coins and gifts (21 Dec), through TanStack Query.
import type {
  FundRequest,
  FundingNeedList,
  GiftId,
  ManagerProofList,
  MoneySummary,
  MyStats,
  PaymentStart,
  PaymentVerify,
  Payout,
  PayoutList,
  ProofLink,
  Redemption,
  RedemptionList,
  Wallet,
} from '@frostlink/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';
import { incidentKeys } from './incident-queries.ts';
import { keys } from './queries.ts';

export const rewardKeys = {
  stats: ['my-stats'] as const,
  needs: (areaId: string) => ['funding-needs', areaId] as const,
  mine: ['my-redemptions'] as const,
  all: ['all-redemptions'] as const,
  proofs: ['manager-proofs'] as const,
  wallet: ['my-wallet'] as const,
  payouts: ['manager-payouts'] as const,
};

/** Earned, spent and coins per year and month (Profile, 21 Dec). */
export function useMoneySummary() {
  return useQuery({
    queryKey: ['my-money'],
    queryFn: () => api.get<MoneySummary>('/me/money'),
  });
}

export function useMyStats() {
  return useQuery({
    queryKey: rewardKeys.stats,
    queryFn: () => api.get<MyStats>('/me/stats'),
    refetchInterval: 30_000,
  });
}

export function useFundingNeeds(areaId: string | null) {
  return useQuery({
    queryKey: rewardKeys.needs(areaId ?? ''),
    queryFn: () =>
      api.get<FundingNeedList>(`/funding/needs?areaId=${encodeURIComponent(areaId ?? '')}`),
    enabled: areaId !== null,
    refetchInterval: 20_000,
  });
}

/** Starts a payment; the answer says how to take it (TEST, RAZORPAY or UPI). */
export function useFund(incidentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: FundRequest) =>
      api
        .post<PaymentStart>(`/incidents/${encodeURIComponent(incidentId)}/funding`, request)
        .then((result) => result.body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['funding-needs'] });
      await client.invalidateQueries({ queryKey: rewardKeys.stats });
    },
  });
}

export function useVerifyPayment(incidentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: PaymentVerify) =>
      api.post(`/incidents/${encodeURIComponent(incidentId)}/funding/verify`, request),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: rewardKeys.stats });
    },
  });
}

// ---------------------------------------------------------------- delivery videos

export function useManagerProofs(enabled = true) {
  return useQuery({
    queryKey: rewardKeys.proofs,
    queryFn: () => api.get<ManagerProofList>('/manager/proofs'),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useDecideProof() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      incidentId,
      userId,
      approve,
    }: {
      incidentId: string;
      userId: string;
      approve: boolean;
    }) =>
      api.post(
        `/manager/proofs/${encodeURIComponent(incidentId)}/${encodeURIComponent(userId)}/decision`,
        { approve },
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: rewardKeys.proofs });
    },
  });
}

/** Upload the delivery video: get a link, send the file straight to S3, then report it. */
export function useUploadProof(incidentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const id = encodeURIComponent(incidentId);
      const link = (
        await api.post<ProofLink>(`/incidents/${id}/proof-link`, {
          contentType: file.type,
          bytes: file.size,
        })
      ).body;
      const form = new FormData();
      for (const [name, value] of Object.entries(link.fields)) form.append(name, value);
      form.append('file', file);
      const upload = await fetch(link.url, { method: 'POST', body: form });
      if (!upload.ok) throw new Error(`Upload failed: ${String(upload.status)}`);
      return api.post(`/incidents/${id}/proof`, { key: link.key });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: incidentKeys.detail(incidentId) });
    },
  });
}

// ---------------------------------------------------------------- wallet and payouts

export function useWallet(enabled = true) {
  return useQuery({
    queryKey: rewardKeys.wallet,
    queryFn: () => api.get<Wallet>('/me/wallet'),
    enabled,
  });
}

export function useSetUpi() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (upiId: string) => api.put('/me/wallet', { upiId }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: rewardKeys.wallet });
      await client.invalidateQueries({ queryKey: keys.me });
    },
  });
}

export function useRequestPayout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<Payout>('/me/payouts', {}).then((result) => result.body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: rewardKeys.wallet });
      await client.invalidateQueries({ queryKey: rewardKeys.stats });
    },
  });
}

export function useAllPayouts(enabled = true) {
  return useQuery({
    queryKey: rewardKeys.payouts,
    queryFn: () => api.get<PayoutList>('/manager/payouts'),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useDecidePayout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ payoutId, paid }: { payoutId: string; paid: boolean }) =>
      api.post(`/manager/payouts/${encodeURIComponent(payoutId)}/decision`, { paid }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: rewardKeys.payouts });
    },
  });
}

export function useMyRedemptions() {
  return useQuery({
    queryKey: rewardKeys.mine,
    queryFn: () => api.get<RedemptionList>('/me/redemptions'),
  });
}

export function useRedeem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (giftId: GiftId) =>
      api.post<Redemption>('/me/redemptions', { giftId }).then((result) => result.body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: rewardKeys.mine });
      await client.invalidateQueries({ queryKey: rewardKeys.stats });
    },
  });
}

export function useAllRedemptions(enabled = true) {
  return useQuery({
    queryKey: rewardKeys.all,
    queryFn: () => api.get<RedemptionList>('/manager/redemptions'),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useDecideRedemption() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ redemptionId, approve }: { redemptionId: string; approve: boolean }) =>
      api
        .post<Redemption>(`/manager/redemptions/${encodeURIComponent(redemptionId)}/decision`, {
          approve,
        })
        .then((result) => result.body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: rewardKeys.all });
    },
  });
}
