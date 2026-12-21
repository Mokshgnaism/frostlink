// Home's numbers, payments, delivery videos, wallets, coins and gifts (added 21 Dec).
//   GET  /me/stats
//   GET  /funding/needs?areaId=                       open help requests nobody pays for (no location)
//   POST /incidents/{incidentId}/funding              "I'll pay for this" → how to pay
//   POST /incidents/{incidentId}/funding/verify       Razorpay signature or UPI reference
//   POST /incidents/{incidentId}/proof-link           where to upload the delivery video
//   POST /incidents/{incidentId}/proof                video uploaded; the 30-minute check starts
//   GET  /manager/proofs                              videos waiting (5-minute view links)
//   POST /manager/proofs/{incidentId}/{userId}/decision
//   GET  /me/wallet, PUT /me/wallet (UPI ID), POST /me/payouts
//   GET  /manager/payouts, POST /manager/payouts/{payoutId}/decision
//   GET  /me/redemptions, POST /me/redemptions, GET /manager/redemptions,
//   POST /manager/redemptions/{redemptionId}/decision
import { noContent, ok, routeByKey, withApi, type ApiHandler } from '@frostlink/backend';
import {
  FundRequestSchema,
  FundingNeedsQuerySchema,
  IncidentParamsSchema,
  PaymentVerifySchema,
  PayoutDecisionSchema,
  PayoutParamsSchema,
  ProofDecisionSchema,
  ProofLinkRequestSchema,
  ProofParamsSchema,
  ProofSubmitSchema,
  RedeemRequestSchema,
  RedemptionDecisionSchema,
  RedemptionParamsSchema,
  SetUpiRequestSchema,
} from '@frostlink/shared';
import { rewardsPorts as ports } from '../adapters/rewards-wiring.ts';
import { apiDeps } from '../adapters/wiring.ts';
import {
  allPayouts,
  allRedemptions,
  createProofLink,
  decidePayout,
  decideProof,
  decideRedemption,
  getMoneySummary,
  getMyStats,
  getWallet,
  listFundingNeeds,
  managerProofs,
  myRedemptions,
  redeemGift,
  requestPayout,
  setUpiId,
  startPayment,
  submitProof,
  verifyPayment,
} from '../domain/rewards.ts';

const routes: Record<string, ApiHandler> = {
  'GET /me/stats': withApi(apiDeps, { auth: 'ANY' }, async ({ user, phone }) =>
    ok(await getMyStats(ports, user, phone)),
  ),
  'GET /funding/needs': withApi(
    apiDeps,
    { auth: 'ANY', query: FundingNeedsQuerySchema },
    async ({ user, query }) => ok(await listFundingNeeds(ports, user, query.areaId)),
  ),
  'POST /incidents/{incidentId}/funding': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema, body: FundRequestSchema },
    async ({ user, phone, params, body, now }) =>
      ok(await startPayment(ports, user, phone, params.incidentId, body, now)),
  ),
  'POST /incidents/{incidentId}/funding/verify': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema, body: PaymentVerifySchema },
    async ({ user, params, body }) => {
      await verifyPayment(ports, user, params.incidentId, body);
      return noContent();
    },
  ),
  'POST /incidents/{incidentId}/proof-link': withApi(
    apiDeps,
    {
      auth: 'APPROVED_VOLUNTEER',
      params: IncidentParamsSchema,
      body: ProofLinkRequestSchema,
      idempotent: false,
    },
    async ({ user, params, body, now }) =>
      ok(await createProofLink(ports, user, params.incidentId, body, now)),
  ),
  'POST /incidents/{incidentId}/proof': withApi(
    apiDeps,
    { auth: 'APPROVED_VOLUNTEER', params: IncidentParamsSchema, body: ProofSubmitSchema },
    async ({ user, phone, params, body, now }) =>
      ok(await submitProof(ports, user, phone, params.incidentId, body.key, now)),
  ),
  'GET /manager/proofs': withApi(apiDeps, { auth: 'MANAGER' }, async ({ user }) =>
    ok(await managerProofs(ports, user)),
  ),
  'POST /manager/proofs/{incidentId}/{userId}/decision': withApi(
    apiDeps,
    { auth: 'MANAGER', params: ProofParamsSchema, body: ProofDecisionSchema },
    async ({ user, params, body, now }) =>
      ok(await decideProof(ports, user, params.incidentId, params.userId, body.approve, now)),
  ),
  'GET /me/money': withApi(apiDeps, { auth: 'ANY' }, async ({ user, phone, now }) =>
    ok(await getMoneySummary(ports, user, phone, now)),
  ),
  'GET /me/wallet': withApi(apiDeps, { auth: 'ANY' }, async ({ user, phone }) =>
    ok(await getWallet(ports, user, phone)),
  ),
  'PUT /me/wallet': withApi(
    apiDeps,
    { auth: 'ANY', body: SetUpiRequestSchema },
    async ({ user, body }) => {
      await setUpiId(ports, user, body.upiId);
      return noContent();
    },
  ),
  'POST /me/payouts': withApi(apiDeps, { auth: 'ANY' }, async ({ user, phone, now }) =>
    ok(await requestPayout(ports, user, phone, now)),
  ),
  'GET /manager/payouts': withApi(apiDeps, { auth: 'MANAGER' }, async () =>
    ok(await allPayouts(ports)),
  ),
  'POST /manager/payouts/{payoutId}/decision': withApi(
    apiDeps,
    { auth: 'MANAGER', params: PayoutParamsSchema, body: PayoutDecisionSchema },
    async ({ user, params, body, now }) =>
      ok(await decidePayout(ports, user, params.payoutId, body.paid, now)),
  ),
  'GET /me/redemptions': withApi(apiDeps, { auth: 'ANY' }, async ({ user }) =>
    ok(await myRedemptions(ports, user)),
  ),
  'POST /me/redemptions': withApi(
    apiDeps,
    { auth: 'ANY', body: RedeemRequestSchema },
    async ({ user, body, now }) => ok(await redeemGift(ports, user, body, now)),
  ),
  'GET /manager/redemptions': withApi(apiDeps, { auth: 'MANAGER' }, async () =>
    ok(await allRedemptions(ports)),
  ),
  'POST /manager/redemptions/{redemptionId}/decision': withApi(
    apiDeps,
    { auth: 'MANAGER', params: RedemptionParamsSchema, body: RedemptionDecisionSchema },
    async ({ user, params, body, now }) =>
      ok(await decideRedemption(ports, user, params.redemptionId, body.approve, now)),
  ),
};

export const handler = routeByKey(routes);
