// What Record Bulk Payment still bills an entity (Troop, Barangay/District Committee, Trefoil
// Guild, CGS) is what it hasn't already paid this registration year. Per the client: a troop
// that adds members pays only those members' Membership Fee, never its Troop Fee, Thinking Day,
// or anyone's Membership a second time, and the same goes for every other roster membership.

interface Filing {
  schoolYear: string
  dateApplied: string
}

/** The day an entity's current registration year began: the earliest Date Applied among its
 *  filings for the same School Year as its latest one. A troop or committee that files again
 *  mid-year for added members is still in the year it already paid for; a filing for a new
 *  School Year starts a new one, where everything is owed again. */
export function registrationYearStart(filings: Filing[], latest: Filing): string {
  return filings.reduce(
    (start, f) =>
      f.schoolYear === latest.schoolYear && f.dateApplied < start ? f.dateApplied : start,
    latest.dateApplied
  )
}

/** A once-a-year fee (Troop Fee, Thinking Day, a committee's Group Fee) for the current
 *  registration year: the highest any of its filings set. A re-filing for added members starts
 *  these blank, since they were charged on the first filing — that never erases a fee the entity
 *  still owes. */
export function registrationYearFee<F extends Filing>(
  filings: F[],
  latest: F,
  fee: (filing: F) => number
): number {
  return filings.reduce(
    (highest, f) => (f.schoolYear === latest.schoolYear ? Math.max(highest, fee(f)) : highest),
    0
  )
}

/** Whether a payment counts toward the registration year that began on `yearStart` — the same
 *  "dated on or after the filing" test the Registrations tab's Paid badge uses (see
 *  troopRegistration/lib/registrationPaymentStatus.ts). */
export function paidSince(payment: { date: string }, yearStart: string): boolean {
  return payment.date >= yearStart
}

/** How much of one fee category has been paid this registration year. */
export function amountPaidSince(
  payments: { date: string; amount: number; category: string }[] | undefined,
  category: string,
  yearStart: string
): number {
  return (payments ?? [])
    .filter((p) => p.category === category && paidSince(p, yearStart))
    .reduce((sum, p) => sum + p.amount, 0)
}

/** A once-a-year flat fee (Troop Fee, Thinking Day, a committee's Group Fee) less what's already
 *  been paid toward it this registration year, never below zero. */
export function flatFeeOutstanding(
  fee: number,
  payments: { date: string; amount: number; category: string }[] | undefined,
  category: string,
  yearStart: string
): number {
  const outstanding = fee - amountPaidSince(payments, category, yearStart)
  return Math.max(0, Math.round(outstanding * 100) / 100)
}
