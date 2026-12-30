// Who pays what. No browser parts: tested by test.mjs. All payments are simulated.
import { STRONG, samePhoto, similarity } from './match.js';

export const PLUS_RM = 24, FREE_PETS = 2, PLUS_PETS = 10;
export const SPONSOR = { name: 'Sample Pet Food', perPet: 2, budget: 500, perDevice: 2 };
export const REWARD = { min: 10, max: 1000 }, SHARES = { all: 1, half: .5, none: 0 };       // what a finder passes on to rescuers
export const passedOn = (amount, share) => Math.round(amount * SHARES[share]);
const YEAR = 365 * 864e5;

export const plusUntil = (payments, now) => {
  const end = Math.max(0, ...payments.filter((p) => p.kind === 'plus').map((p) => p.at + YEAR));
  return end > now ? end : null;
};
export const sponsorLeft = (payments) => SPONSOR.budget - payments.filter((p) => p.kind === 'sponsor').reduce((s, p) => s + p.amount, 0);

// Why the sponsor does not pay for this new pet, or null. `pets` are the owner's, `payments` everyone's. Payments keep the
// photo fingerprints, so removing a pet and registering it again pays nothing.
// shortcut: a cleared browser counts as a new owner; confirm owners, for example by phone, before real money.
export function sponsorRefuses(pet, pets, payments) {
  const paid = payments.filter((p) => p.kind === 'sponsor');
  if (paid.some((p) => p.hashes.some((a) => pet.hashes.some((b) => samePhoto(a, b))))) return 'these photos were sponsored before';
  if (pets.some((p) => p.species === pet.species && p.vectors.some((a) => pet.vectors.some((b) => similarity(a, b) >= STRONG)))) return 'it looks like a pet you already registered';
  if (paid.filter((p) => p.device === pet.device).length >= SPONSOR.perDevice) return `the sponsor pays for ${SPONSOR.perDevice} pets per owner`;
  if (sponsorLeft(payments) < SPONSOR.perPet) return 'the sponsor budget is used up';
  return null;
}
