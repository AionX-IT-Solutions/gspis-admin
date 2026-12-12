import type { TrefoilGuildMember } from '../types/trefoilGuild.types'
import type { TrefoilGuildRegistration } from '../types/trefoilGuildRegistration.types'

// Same "current state" pattern as Troops' own findLatestRegistration (features/
// troopRegistration/lib/registrationPaymentStatus.ts) — the Payment tab always pays toward a
// guild's most recently filed registration.
function findLatestRegistration(
  registrations: TrefoilGuildRegistration[],
  trefoilGuildId: string
): TrefoilGuildRegistration | undefined {
  return [...registrations]
    .filter((r) => r.trefoilGuildId === trefoilGuildId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

/** Whether this registration's per-member "Members: Re-reg/New" fee has actually been
 *  collected, derived entirely from the Payment tab's own bulk-payment ledger
 *  (TrefoilGuildMember.payments) instead of a separate recorded-payment flag — same "only
 *  ever one place marks this paid" principle as Troops' own findRecordedMembershipPayment.
 *  Unlike Troops, this fee has no national/council split, so there's no amount/ratio to
 *  compute here — this only ever answers paid or not.
 *
 *  Only ever true for a guild's most recently filed registration — an older, superseded
 *  filing has no reliable way to be distinguished from the current one by payment date alone
 *  and is simply never shown as paid. */
export function hasRecordedMembershipPayment(
  registration: TrefoilGuildRegistration,
  registrations: TrefoilGuildRegistration[],
  members: TrefoilGuildMember[]
): boolean {
  const latest = findLatestRegistration(registrations, registration.trefoilGuildId)
  if (latest?.id !== registration.id) return false
  return members
    .filter((m) => m.trefoilGuildId === registration.trefoilGuildId)
    .flatMap((m) => m.payments ?? [])
    .some((p) => p.category === 'membership' && p.date >= registration.dateApplied)
}
