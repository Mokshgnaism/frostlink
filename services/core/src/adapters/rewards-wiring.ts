// Builds the rewards adapters: payments, delivery videos, wallets, coins, gifts (21 Dec).
import { DynamoRewardsStore, S3ProofVideoStore, SsmPaymentGateway } from '@frostlink/backend';
import type { RewardsPorts } from '../domain/rewards.ts';
import { incidentPorts, incidentStore } from './incident-wiring.ts';
import { logger } from './wiring.ts';

export const rewardsStore = new DynamoRewardsStore({
  incidents: process.env.INCIDENTS_TABLE ?? '',
  users: process.env.USERS_TABLE ?? '',
});

export const rewardsPorts: RewardsPorts = {
  incidents: incidentStore,
  rewards: rewardsStore,
  videos: new S3ProofVideoStore(process.env.PHOTOS_BUCKET ?? ''),
  payments: new SsmPaymentGateway(process.env.STAGE ?? 'dev'),
  timers: incidentPorts.timers,
  timeScale: incidentPorts.timeScale,
  warn: (message, details) => {
    logger.warn(message, details);
  },
};
