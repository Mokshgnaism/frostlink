// ULIDs (docs/api/README.md §3): time-ordered, so DynamoDB sort keys read newest-last.
// No dependency: Web Crypto is global in Node 22 and in browsers.
/** Web Crypto, typed here because packages/shared has neither DOM nor Node types. */
declare const crypto: { getRandomValues<T extends Uint8Array>(array: T): T };

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newUlid(now: Date = new Date()): string {
  let time = now.getTime();
  let timePart = '';
  for (let index = 0; index < 10; index += 1) {
    timePart = (ALPHABET[time % 32] ?? '0') + timePart;
    time = Math.floor(time / 32);
  }
  const random = crypto.getRandomValues(new Uint8Array(16));
  let randomPart = '';
  for (const byte of random) randomPart += ALPHABET[byte % 32] ?? '0';
  return timePart + randomPart;
}
