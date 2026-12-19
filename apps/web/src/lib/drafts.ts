// Report drafts live in IndexedDB, saved on every change, so a dropped network or a closed
// tab loses nothing (QUA-2, SCN-5). The Idempotency-Key is part of the draft, so sending the
// same draft twice can never create two reports.
import { del, get, set } from 'idb-keyval';

const DRAFT_KEY = 'frostlink:report-draft';

export interface ReportDraft {
  idempotencyKey: string;
  updatedAt: string;
  values: Record<string, unknown>;
}

export async function loadDraft(): Promise<ReportDraft | undefined> {
  return get<ReportDraft>(DRAFT_KEY);
}

export async function saveDraft(draft: ReportDraft): Promise<void> {
  await set(DRAFT_KEY, draft);
}

export async function clearDraft(): Promise<void> {
  await del(DRAFT_KEY);
}
