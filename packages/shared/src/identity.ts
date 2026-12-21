// Account verification with a government ID through DigiLocker (21 Dec, at the humans' request).
// An account is "verified" once the person signs in to DigiLocker and it shows a government ID:
// e-Aadhaar linked, or an issued Aadhaar, PAN or driving licence. FrostLink keeps only which
// kinds of ID were seen, when, and the name on record: never an ID number, date of birth or the
// DigiLocker mobile number (Aadhaar Act: no storing Aadhaar numbers).
import { z } from 'zod';
import type { IsoDateTime } from './common.ts';

/** DigiLocker document types that count as government ID (codes from the Requester spec). */
export const GOVERNMENT_ID_DOCTYPES = {
  ADHAR: 'AADHAAR',
  PANCR: 'PAN',
  DRVLC: 'DRIVING_LICENCE',
} as const;
export type GovernmentId = (typeof GOVERNMENT_ID_DOCTYPES)[keyof typeof GOVERNMENT_ID_DOCTYPES];

/** POST /me/identity/start: where to send the person (DigiLocker's own sign-in page). */
export interface IdentityStart {
  url: string;
}

/** POST /me/identity/complete: what DigiLocker sent back to the app's redirect page. */
export const IdentityCompleteSchema = z
  .object({
    code: z.string().min(1).max(512),
    state: z.string().regex(/^[A-Za-z0-9_-]{20,128}$/),
  })
  .strict();
export type IdentityComplete = z.infer<typeof IdentityCompleteSchema>;

export interface IdentityView {
  verified: boolean;
  method: 'DIGILOCKER' | null;
  documents: GovernmentId[];
  verifiedAt: IsoDateTime | null;
  /** The name as registered with DigiLocker, shown only to the person. */
  name: string | null;
}
