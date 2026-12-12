import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { useAppStore } from '@/app/store/app.store'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useDocumentPreview } from '@/shared/hooks/useDocumentPreview'
import { uploadFile } from '@/shared/lib/storageSync'
import { formatDate, toInputDate, todayLocalIso } from '@/shared/lib/utils'
import { usePOSStore } from '@/features/pos/store/pos.store'
import { useRentalsStore } from '@/features/rentals/store/rentals.store'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import { membershipPaymentCouncilShare } from '@/features/troopRegistration/lib/registrationPaymentStatus'
import { useCashReceiptRows } from '@/features/scrd/hooks/useCashReceiptRows'
import { useBanksStore, bankDisplayName } from '@/features/scrd/store/banks.store'
import { useDailyCollectionsStore } from '../store/dailyCollections.store'
import type {
  CashDepositLine,
  DailyCollectionAttachment,
  ManualReceiptLine
} from '../types/dailyCollection.types'
import {
  exportDailyCollectionsExcel,
  exportDailyCollectionsPdf,
  exportDailyCollectionsDocx,
  buildDailyCollectionsPdfDoc,
  type DailyCollectionsData,
  type DailyCollectionReceiptRow
} from '../lib/financialReportsExport'

function newManualLine(): ManualReceiptLine {
  return {
    id: crypto.randomUUID(),
    siNo: '',
    receivedFrom: '',
    nes: 0,
    bcFee: 0,
    dcFee: 0,
    tgFee: 0,
    csf: 0,
    iccg: 0,
    memReg: 0,
    rentals: 0,
    refundOfCa: 0,
    troopFee: 0,
    thinkingDay: 0
  }
}

function newDepositLine(date: string): CashDepositLine {
  return {
    id: crypto.randomUUID(),
    bankId: '',
    bankName: '',
    saNo: '',
    purpose: '',
    amount: 0,
    coverageFrom: date,
    coverageTo: date
  }
}

function manualLineToRow(l: ManualReceiptLine): DailyCollectionReceiptRow {
  return {
    siNo: l.siNo,
    receivedFrom: l.receivedFrom,
    nes: l.nes,
    bcFee: l.bcFee,
    dcFee: l.dcFee,
    tgFee: l.tgFee,
    csf: l.csf,
    iccg: l.iccg,
    memReg: l.memReg,
    rentals: l.rentals,
    refundOfCa: l.refundOfCa,
    troopFee: l.troopFee,
    thinkingDay: l.thinkingDay,
    amount:
      l.nes +
      l.bcFee +
      l.dcFee +
      l.tgFee +
      l.csf +
      l.iccg +
      l.memReg +
      l.rentals +
      l.refundOfCa +
      l.troopFee +
      l.thinkingDay
  }
}

const emptyReceiptTotals = {
  nes: 0,
  bcFee: 0,
  dcFee: 0,
  tgFee: 0,
  csf: 0,
  iccg: 0,
  memReg: 0,
  rentals: 0,
  refundOfCa: 0,
  troopFee: 0,
  thinkingDay: 0,
  amount: 0
}

export function useDailyCollectionsTab() {
  const { t } = useTranslation()
  const toast = useToast()
  const preview = useDocumentPreview()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:reports')
  const currentUser = useAppStore((s) => s.currentUser)

  const reports = useDailyCollectionsStore((s) => s.reports)
  const saveReportAction = useDailyCollectionsStore((s) => s.saveReport)
  const addAttachmentAction = useDailyCollectionsStore((s) => s.addAttachment)
  const deleteAttachmentAction = useDailyCollectionsStore((s) => s.deleteAttachment)

  const sales = usePOSStore((s) => s.sales)
  const bookings = useRentalsStore((s) => s.bookings)
  const spaces = useRentalsStore((s) => s.spaces)
  const scoutMembers = useTroopsStore((s) => s.scoutMembers)
  const troops = useTroopsStore((s) => s.troops)
  const troopRegistrations = useTroopRegistrationStore((s) => s.registrations)
  // The same merged (vouchers + all 9 registration modules' direct-read fee/payment records)
  // source SCRD/Council Budget/Income Statement already pull from — see useCashReceiptRows.ts.
  // The Troop Registration council-share rows (sourceModule 'troop-membership', category
  // 'Council Support Fund') are excluded below wherever this is consumed: this report already has
  // its own dedicated, per-payment scoutMembers loop for that slice (the Mem. Reg. column),
  // which predates this shared hook and has finer (per-payment, not per-registration-aggregate)
  // date granularity than useCashReceiptRows' single summarized row — merging both would double
  // -count the same money.
  const cashReceipts = useCashReceiptRows()
  const banks = useBanksStore((s) => s.banks)

  // The report is normally a single calendar date (dateFrom === dateTo), matching the
  // Council's one-form-per-day paper form — that stays the default and the only mode that's
  // editable/saveable. Widening dateTo past dateFrom switches to a read-only consolidated
  // view across every saved day in between (for e.g. depositing/exporting a week's worth of
  // accumulated, undeposited cash in one bank trip) without changing how each day is stored.
  const [dateFrom, setDateFromRaw] = useState(todayLocalIso())
  const [dateTo, setDateToRaw] = useState(todayLocalIso())
  const isRange = dateFrom !== dateTo

  function setDateFrom(value: string) {
    setDateFromRaw(value)
    setDateToRaw((prev) => (value > prev ? value : prev))
  }
  function setDateTo(value: string) {
    setDateToRaw(value)
    setDateFromRaw((prev) => (value < prev ? value : prev))
  }

  const existingReport = !isRange ? (reports.find((r) => r.date === dateFrom) ?? null) : null

  const [beginningBalance, setBeginningBalance] = useState(0)
  const [manualReceipts, setManualReceipts] = useState<ManualReceiptLine[]>([])
  const [deposits, setDeposits] = useState<CashDepositLine[]>([])
  const [uploadingAttachment, setUploadingAttachment] = useState(false)

  // Sums auto-generated receipts (POS sales, rental bookings, membership payments, approved
  // JV cash receipts) across whatever dates match `datePredicate` — used below to carry the
  // undeposited balance forward across days that were never opened/saved as their own report,
  // since those days' auto receipts would otherwise silently vanish from the running total.
  function autoReceiptsTotalWhere(datePredicate: (date: string) => boolean): number {
    let total = 0
    for (const s of sales) {
      if (s.voided || !datePredicate(toInputDate(s.createdAt))) continue
      total += s.totalAmount
    }
    for (const b of bookings) {
      if (!datePredicate(b.bookingDate) || (b.status !== 'confirmed' && b.status !== 'completed'))
        continue
      total += b.amountPaid ?? b.totalAmount
    }
    for (const m of scoutMembers) {
      for (const payment of m.payments ?? []) {
        if (payment.amount <= 0) continue
        if (payment.category === 'membership') {
          // Membership Fee has a National HQ pass-through split, AND (see the matching change
          // in rawAutoReceiptRows below for the full reasoning) isn't recognized as Council
          // cash at all until its second, internal "Council Share Receipt" has been printed —
          // bucketed under THAT receipt's own date, not the original Troop-level collection
          // date.
          if (
            !payment.councilShareReceipt ||
            !datePredicate(toInputDate(payment.councilShareReceipt.date))
          ) {
            continue
          }
          total += membershipPaymentCouncilShare(payment, m.troopId, troopRegistrations)
        } else {
          if (!datePredicate(payment.date)) continue
          total += payment.amount
        }
      }
    }
    for (const t of troops) {
      for (const payment of t.flatFeePayments ?? []) {
        // Same gated-on-its-own-council-share-receipt treatment as 'membership' MemberPayments
        // above — see FlatFeeCategory's own comment on why 'leader_membership' shares that
        // same council-share tracking.
        if (payment.amount <= 0 || payment.category !== 'leader_membership') continue
        if (
          !payment.councilShareReceipt ||
          !datePredicate(toInputDate(payment.councilShareReceipt.date))
        ) {
          continue
        }
        total += membershipPaymentCouncilShare(payment, t.id, troopRegistrations)
      }
    }
    for (const r of cashReceipts) {
      // Already counted above via the scoutMembers loop — see the note on `cashReceipts` itself.
      if (r.sourceModule === 'troop-membership' || r.category === 'Membership') continue
      if (!datePredicate(toInputDate(r.date))) continue
      total += r.amount
    }
    return total
  }

  // Walks back to the nearest EARLIER saved report and rolls forward — never shortcuts on
  // `date`'s own saved beginningBalance, even when one exists. Used two ways: as the fallback
  // half of beginningBalanceAsOf below (when `date` has no save of its own yet), and standalone
  // to detect drift (see recomputedBeginningBalance) — a day's own saved beginningBalance can go
  // stale when a transaction dated before it gets entered into the system afterward, since
  // nothing retroactively updates an already-saved day's own stored value.
  function computeFromAnchor(date: string): number {
    const anchor = reports
      .filter((r) => r.date < date)
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0]
    // No report has EVER been saved before `date` — not the same as "nothing happened before
    // it". Auto-sourced receipts (Payments/POS/Rentals) exist independently of whether anyone
    // opened and saved a Daily Collections report for their date, so a flat 0 here was silently
    // dropping every one of them. Manual receipts/deposits can't exist in this unanchored
    // stretch regardless (both only ever live inside a saved report), so summing auto receipts
    // alone is the complete, correct answer for "no anchor yet".
    if (!anchor) {
      return Math.max(0, Math.round(autoReceiptsTotalWhere((d) => d < date) * 100) / 100)
    }
    const anchorManualTotal = anchor.manualReceipts.reduce(
      (s, l) =>
        s +
        l.nes +
        l.bcFee +
        l.dcFee +
        l.tgFee +
        l.csf +
        l.iccg +
        l.memReg +
        l.rentals +
        l.refundOfCa +
        l.troopFee +
        l.thinkingDay,
      0
    )
    const anchorDepositTotal = anchor.deposits.reduce((s, d) => s + d.amount, 0)
    const anchorAutoTotal = autoReceiptsTotalWhere((d) => d === anchor.date)
    const gapAutoTotal = autoReceiptsTotalWhere((d) => d > anchor.date && d < date)
    const running =
      anchor.beginningBalance +
      anchorAutoTotal +
      anchorManualTotal -
      anchorDepositTotal +
      gapAutoTotal
    return Math.max(0, Math.round(running * 100) / 100)
  }

  // The true running undeposited balance as of the start of `date` — the closest saved
  // report's own beginning balance plus every day's receipts minus deposits since, including
  // gap days nobody opened a report for. Falls back to that day's own saved beginning balance
  // when a report already exists for it.
  function beginningBalanceAsOf(date: string): number {
    const saved = reports.find((r) => r.date === date)
    if (saved) return saved.beginningBalance
    return computeFromAnchor(date)
  }

  // Loads the saved report for dateFrom, or seeds a blank one carrying forward the running
  // undeposited balance — only in single-day mode; range mode is read-only, so there's
  // nothing to load into the editable fields.
  useEffect(() => {
    if (isRange) return
    if (existingReport) {
      setBeginningBalance(existingReport.beginningBalance)
      setManualReceipts(existingReport.manualReceipts)
      setDeposits(existingReport.deposits)
      return
    }
    setBeginningBalance(beginningBalanceAsOf(dateFrom))
    setManualReceipts([])
    setDeposits([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFrom, isRange, existingReport?.id])

  // Clears the single-day editable state on entering range mode, so a stale in-progress edit
  // doesn't render mixed in with the range's read-only rows.
  useEffect(() => {
    if (!isRange) return
    setManualReceipts([])
    setDeposits([])
  }, [isRange])

  // Auto-generated rows (POS/Rentals/Troops/JV) for every date in [dateFrom, dateTo] — a
  // single day is just the range's degenerate case, so this covers both modes.
  const rawAutoReceiptRows: DailyCollectionReceiptRow[] = useMemo(() => {
    const rows: DailyCollectionReceiptRow[] = []
    const inRange = (d: string) => d >= dateFrom && d <= dateTo

    for (const s of sales) {
      if (s.voided || !inRange(toInputDate(s.createdAt))) continue
      rows.push({
        siNo: s.saleNumber,
        receivedFrom: s.memberName ?? t('reports.dailyCollections.walkIn'),
        nes: s.totalAmount,
        bcFee: 0,
        dcFee: 0,
        tgFee: 0,
        csf: 0,
        iccg: 0,
        memReg: 0,
        rentals: 0,
        refundOfCa: 0,
        troopFee: 0,
        thinkingDay: 0,
        amount: s.totalAmount
      })
    }

    for (const b of bookings) {
      if (!inRange(b.bookingDate) || (b.status !== 'confirmed' && b.status !== 'completed'))
        continue
      const amount = b.amountPaid ?? b.totalAmount
      rows.push({
        siNo: spaces.find((sp) => sp.id === b.rentalSpaceId)?.name ?? '',
        receivedFrom: b.renterName,
        nes: 0,
        bcFee: 0,
        dcFee: 0,
        tgFee: 0,
        csf: 0,
        iccg: 0,
        memReg: 0,
        rentals: amount,
        refundOfCa: 0,
        troopFee: 0,
        thinkingDay: 0,
        amount
      })
    }

    // Membership Fee's council-retained share — grouped by bulkPaymentId so one Record Bulk
    // Payment (covering however many members, and/or the Troop Leader's own leader_membership
    // share when paid in the same transaction) shows as ONE row, "isang resibo, isang entry"
    // like every other row in this report, instead of one row per covered member. Training/
    // Camping Fees don't share this concern (no council-share split, no per-member fan-out to
    // re-combine), so they keep their own simple per-payment row below, unchanged. Only counted
    // once its own second, internal "Council Share Receipt" has been printed (see
    // PrintCouncilShareReceiptModal) — bucketed under THAT receipt's own date/number, not the
    // original Troop-level collection date, matching registrationCashReceipts.ts's
    // fromTroopRegistrations.
    interface MembershipGroup {
      paidByName?: string
      leaderName?: string
      troopNumber: string
      receiptNumber?: string
      amount: number
    }
    const membershipGroups = new Map<string, MembershipGroup>()
    function addToMembershipGroup(
      key: string,
      payment: { paidByName?: string; councilShareReceipt?: { receiptNumber: string } },
      troop: { troopNumber: string; leaderName: string } | undefined,
      creditedAmount: number
    ) {
      const existing = membershipGroups.get(key)
      if (existing) {
        existing.amount += creditedAmount
        existing.paidByName ??= payment.paidByName
        existing.receiptNumber ??= payment.councilShareReceipt?.receiptNumber
      } else {
        membershipGroups.set(key, {
          paidByName: payment.paidByName,
          leaderName: troop?.leaderName,
          troopNumber: troop?.troopNumber ?? '',
          receiptNumber: payment.councilShareReceipt?.receiptNumber,
          amount: creditedAmount
        })
      }
    }

    for (const m of scoutMembers) {
      for (const payment of m.payments ?? []) {
        if (payment.amount <= 0) continue
        if (payment.category === 'membership') {
          // Membership Fee has a National HQ pass-through split (most of what's collected
          // isn't Council income) — only its council-retained ratio counts here, matching
          // registrationCashReceipts.ts's fromTroopRegistrations.
          if (
            !payment.councilShareReceipt ||
            !inRange(toInputDate(payment.councilShareReceipt.date))
          ) {
            continue
          }
          const creditedAmount = membershipPaymentCouncilShare(
            payment,
            m.troopId,
            troopRegistrations
          )
          if (creditedAmount <= 0) continue
          addToMembershipGroup(
            payment.bulkPaymentId ?? `single-${payment.id}`,
            payment,
            troops.find((tr) => tr.id === m.troopId),
            creditedAmount
          )
          continue
        }
        // Training/Camping Fees have no council-share split, so they stay at face value, as
        // their own per-member row (unlike Membership Fee, there's no remittance to combine).
        if (!inRange(payment.date)) continue
        rows.push({
          siNo: troops.find((tr) => tr.id === m.troopId)?.troopNumber ?? '',
          receivedFrom: m.fullName,
          nes: 0,
          bcFee: 0,
          dcFee: 0,
          tgFee: 0,
          csf: 0,
          iccg: 0,
          memReg: payment.amount,
          rentals: 0,
          refundOfCa: 0,
          troopFee: 0,
          thinkingDay: 0,
          amount: payment.amount
        })
      }
    }

    // 'leader_membership' FlatFeePayments — same council-share-receipt gate as 'membership'
    // MemberPayments above, folded into the same bulkPaymentId group when the Troop Leader's
    // own share was paid alongside the per-member lines (its only appearance in this report —
    // Troop Fee/Thinking Day Fee's cashReceipts-sourced rows below skip it, see
    // fromTroopFlatFeePayments).
    for (const t of troops) {
      for (const payment of t.flatFeePayments ?? []) {
        if (payment.amount <= 0 || payment.category !== 'leader_membership') continue
        if (
          !payment.councilShareReceipt ||
          !inRange(toInputDate(payment.councilShareReceipt.date))
        ) {
          continue
        }
        const creditedAmount = membershipPaymentCouncilShare(payment, t.id, troopRegistrations)
        if (creditedAmount <= 0) continue
        addToMembershipGroup(
          payment.bulkPaymentId ?? `single-${payment.id}`,
          payment,
          t,
          creditedAmount
        )
      }
    }

    for (const g of membershipGroups.values()) {
      rows.push({
        siNo: g.receiptNumber ?? g.troopNumber,
        receivedFrom: g.paidByName || g.leaderName || '',
        nes: 0,
        bcFee: 0,
        dcFee: 0,
        tgFee: 0,
        csf: 0,
        iccg: 0,
        memReg: g.amount,
        rentals: 0,
        refundOfCa: 0,
        troopFee: 0,
        thinkingDay: 0,
        amount: g.amount
      })
    }

    // Every other real income source (Troop Fee/Thinking Day Fee, BC/DC/TG Group Fee, ICCG/
    // OAVF/Honorary/Associate Member fees, Cash Advance Refunds, any manually posted Journal
    // Voucher credit) — read from the same merged cashReceipts source SCRD/Council Budget/
    // Income Statement already use (see the `cashReceipts` declaration above). The Troop
    // Registration council-share rows are skipped here — already counted via the scoutMembers loop
    // above (Mem. Reg.), and their 'Council Support Fund' category would otherwise land in CSF. Most
    // of the rest match one of the paper form's own fixed columns (see CashReceiptCategory in
    // scrd/types/cashReceipts.types.ts for the exact account text each registration module posts)
    // and land there, same as Mem. Reg./Rentals do above for their own auto sources; everything
    // else (Training/Camping Fees, Interest Income, Other Operations — not tied to a single
    // registration module) doesn't fit any fixed column, so it's counted in the row's own total
    // (still real cash — see Total Cash Collection) without a column of its own.
    //
    // OAVF/Honorary/Associate Member fees don't get their own columns (unlike BC/DC/TG Fee) —
    // this report folds all three into Mem. Reg. alongside Troops' own membership fee, instead
    // of a dedicated column each.
    for (const r of cashReceipts) {
      if (r.sourceModule === 'troop-membership' || r.category === 'Membership') continue
      if (!inRange(toInputDate(r.date))) continue
      const isRefundOfCa = r.category === 'Cash Advance Refund'
      const isBcFee = r.category === 'BC Group Fee'
      const isDcFee = r.category === 'DC Group Fee'
      const isTgFee = r.category === 'TG Group Fee'
      const isCsf = r.category === 'Council Support Fund'
      const isIccg = r.category === 'CGS Registration Fee'
      const isTroopFee = r.category === 'Troop Fees'
      const isThinkingDay = r.category === 'Thinking Day Fund'
      const isMemRegFee =
        r.category === 'OAVF/Career Woman Membership Fee' ||
        r.category === 'Honorary Member Fee' ||
        r.category === 'Associate Member Fee'
      rows.push({
        siNo: r.referenceNumber ?? '',
        receivedFrom: r.payor,
        nes: 0,
        bcFee: isBcFee ? r.amount : 0,
        dcFee: isDcFee ? r.amount : 0,
        tgFee: isTgFee ? r.amount : 0,
        csf: isCsf ? r.amount : 0,
        iccg: isIccg ? r.amount : 0,
        memReg: isMemRegFee ? r.amount : 0,
        rentals: 0,
        refundOfCa: isRefundOfCa ? r.amount : 0,
        troopFee: isTroopFee ? r.amount : 0,
        thinkingDay: isThinkingDay ? r.amount : 0,
        amount: r.amount
      })
    }

    return rows
  }, [
    sales,
    bookings,
    spaces,
    scoutMembers,
    troops,
    troopRegistrations,
    cashReceipts,
    dateFrom,
    dateTo,
    t
  ])

  // Every saved report touching the selected range — only meaningful in range mode, where it
  // supplies the (read-only) manual receipts, deposits, and attachments that would otherwise
  // live behind each individual day's editable form.
  const rangeReports = useMemo(
    () => reports.filter((r) => r.date >= dateFrom && r.date <= dateTo),
    [reports, dateFrom, dateTo]
  )

  // In range mode, hand-entered receipt lines aren't editable here (they belong to whichever
  // day they were saved under), so fold them into the same read-only/locked rows as the
  // auto-generated ones instead of the editable manualReceipts table.
  const autoReceiptRows: DailyCollectionReceiptRow[] = useMemo(() => {
    if (!isRange) return rawAutoReceiptRows
    const savedManualRows = rangeReports.flatMap((r) => r.manualReceipts.map(manualLineToRow))
    return [...rawAutoReceiptRows, ...savedManualRows]
  }, [isRange, rawAutoReceiptRows, rangeReports])

  const manualReceiptRows: DailyCollectionReceiptRow[] = useMemo(
    () => manualReceipts.map(manualLineToRow),
    [manualReceipts]
  )

  const receiptRows = useMemo(
    () => [...autoReceiptRows, ...manualReceiptRows],
    [autoReceiptRows, manualReceiptRows]
  )

  const receiptTotals = useMemo(
    () =>
      receiptRows.reduce(
        (t, r) => ({
          nes: t.nes + r.nes,
          bcFee: t.bcFee + r.bcFee,
          dcFee: t.dcFee + r.dcFee,
          tgFee: t.tgFee + r.tgFee,
          csf: t.csf + r.csf,
          iccg: t.iccg + r.iccg,
          memReg: t.memReg + r.memReg,
          rentals: t.rentals + r.rentals,
          refundOfCa: t.refundOfCa + r.refundOfCa,
          troopFee: t.troopFee + r.troopFee,
          thinkingDay: t.thinkingDay + r.thinkingDay,
          amount: t.amount + r.amount
        }),
        { ...emptyReceiptTotals }
      ),
    [receiptRows]
  )

  // Deposits follow this split: editable local state for the single day being worked on, or
  // a read-only union of every saved day's rows when viewing a range. Attachments have no
  // local draft state at all — uploading/deleting one commits straight to the store (see
  // handleUploadAttachment/handleDeleteAttachment below), so this always reads the store's
  // current value directly rather than mirroring it into local state that could go stale.
  const effectiveDeposits: CashDepositLine[] = isRange
    ? rangeReports.flatMap((r) => r.deposits)
    : deposits
  const effectiveAttachments: DailyCollectionAttachment[] = isRange
    ? rangeReports.flatMap((r) => r.attachments)
    : (existingReport?.attachments ?? [])
  const effectiveBeginningBalance = isRange ? beginningBalanceAsOf(dateFrom) : beginningBalance

  // Only meaningful in single-day mode, where `beginningBalance` is a saved/editable snapshot —
  // compares it against a fresh anchor-chain recompute that ignores that snapshot entirely, to
  // surface exactly the drift that happens when a transaction dated before `dateFrom` gets
  // entered into the system after this day's report was already saved (see computeFromAnchor's
  // own comment). Rounded to cents before comparing so float drift doesn't produce a false flag.
  const recomputedBeginningBalance = isRange ? null : computeFromAnchor(dateFrom)
  const beginningBalanceStale =
    !isRange &&
    recomputedBeginningBalance !== null &&
    Math.round(beginningBalance * 100) !== Math.round(recomputedBeginningBalance * 100)
  function applyRecomputedBeginningBalance() {
    if (recomputedBeginningBalance === null) return
    setBeginningBalance(recomputedBeginningBalance)
  }

  const totalCashCollection = receiptTotals.amount
  const totalCashOnHand = effectiveBeginningBalance + totalCashCollection
  const totalDeposited = effectiveDeposits.reduce((s, d) => s + d.amount, 0)
  const balanceUndeposited = totalCashOnHand - totalDeposited

  function addManualReceipt() {
    if (isRange) return
    setManualReceipts((p) => [...p, newManualLine()])
  }
  function updateManualReceipt(id: string, patch: Partial<ManualReceiptLine>) {
    setManualReceipts((p) => p.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }
  function removeManualReceipt(id: string) {
    setManualReceipts((p) => p.filter((l) => l.id !== id))
  }

  function addDeposit() {
    if (isRange) return
    setDeposits((p) => [...p, newDepositLine(dateFrom)])
  }
  function updateDeposit(id: string, patch: Partial<CashDepositLine>) {
    setDeposits((p) => p.map((d) => (d.id === id ? { ...d, ...patch } : d)))
  }
  function setDepositBank(id: string, bankId: string) {
    const bank = banks.find((b) => b.id === bankId)
    setDeposits((p) =>
      p.map((d) =>
        d.id === id
          ? {
              ...d,
              bankId,
              bankName: bank ? bankDisplayName(bank) : '',
              saNo: bank?.accountNumber ?? ''
            }
          : d
      )
    )
  }
  function removeDeposit(id: string) {
    setDeposits((p) => p.filter((d) => d.id !== id))
  }

  function handleSave() {
    if (!canManage || isRange) return
    saveReportAction({
      date: dateFrom,
      beginningBalance,
      manualReceipts,
      deposits,
      preparedBy: existingReport?.preparedBy ?? currentUser?.fullName ?? 'System'
    })
    toast.success(t('reports.dailyCollections.toast.saved'))
  }

  async function handleUploadAttachment(file: File) {
    if (!canManage || isRange) return
    setUploadingAttachment(true)
    try {
      const path = `dailyCollectionAttachments/${dateFrom}/${Date.now()}-${file.name}`
      const url = await uploadFile(path, file)
      addAttachmentAction(dateFrom, {
        id: crypto.randomUUID(),
        name: file.name,
        url,
        storagePath: path,
        uploadedAt: new Date().toISOString(),
        uploadedBy: currentUser?.fullName ?? 'System'
      })
      toast.success(t('reports.dailyCollections.toast.attachmentUploaded'))
    } catch {
      toast.error(t('reports.dailyCollections.toast.attachmentFailed'))
    } finally {
      setUploadingAttachment(false)
    }
  }

  function handleDeleteAttachment(attachmentId: string) {
    if (!canManage || isRange || !existingReport) return
    deleteAttachmentAction(existingReport.id, attachmentId)
    toast.success(t('reports.dailyCollections.toast.attachmentDeleted'))
  }

  const dateLabel = isRange
    ? `${formatDate(dateFrom)} – ${formatDate(dateTo)}`
    : formatDate(dateFrom)
  const preparedByDisplay = existingReport?.preparedBy ?? currentUser?.fullName ?? ''

  // A report existing for today isn't the same as today's CURRENT edits being persisted —
  // adding a deposit line (or any other edit) after the last Save leaves this local state
  // ahead of what's actually in dailyCollections.store.ts, which is what every other reader
  // of this data (e.g. SCRD's useBankBalances.ts, computing bank balances from saved deposits)
  // actually sees. Comparing against the saved snapshot catches that gap instead of showing a
  // stale "Saved" badge while unsaved changes (like a not-yet-persisted bank deposit) silently
  // don't show up anywhere else yet.
  const isSaved =
    !isRange &&
    !!existingReport &&
    existingReport.beginningBalance === beginningBalance &&
    JSON.stringify(existingReport.manualReceipts) === JSON.stringify(manualReceipts) &&
    JSON.stringify(existingReport.deposits) === JSON.stringify(deposits)

  // The exported paper form only has a Bank/S-A No./Purpose/Amount deposit table (matches
  // the Council's physical form exactly), so a multi-day coverage range rides along inside
  // the Purpose cell instead of adding a column — keeps the printed form's layout unchanged.
  function depositPurposeForExport(d: CashDepositLine): string {
    if (d.coverageFrom && d.coverageTo && d.coverageFrom !== d.coverageTo) {
      const range = `${formatDate(d.coverageFrom)} – ${formatDate(d.coverageTo)}`
      return d.purpose ? `${d.purpose} (covers ${range})` : `Covers ${range}`
    }
    return d.purpose
  }

  function reportData(): DailyCollectionsData {
    return {
      dateLabel,
      preparedBy: preparedByDisplay,
      beginningBalance: effectiveBeginningBalance,
      receiptRows,
      receiptTotals,
      totalCashCollection,
      totalCashOnHand,
      depositRows: effectiveDeposits.map((d) => ({
        bankName: d.bankName,
        saNo: d.saNo,
        purpose: depositPurposeForExport(d),
        amount: d.amount
      })),
      totalDeposited,
      balanceUndeposited
    }
  }

  async function handleView() {
    preview.openPreview(await buildDailyCollectionsPdfDoc(reportData()))
  }
  function handleExportExcel() {
    exportDailyCollectionsExcel(reportData())
    toast.success(t('reports.dailyCollections.toast.excel'))
  }
  function handleExportPdf() {
    exportDailyCollectionsPdf(reportData())
    toast.success(t('reports.dailyCollections.toast.pdf'))
  }
  function handleExportWord() {
    exportDailyCollectionsDocx(reportData())
    toast.success(t('reports.dailyCollections.toast.word'))
  }

  return {
    canManage,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    isRange,
    beginningBalance: effectiveBeginningBalance,
    setBeginningBalance,
    recomputedBeginningBalance,
    beginningBalanceStale,
    applyRecomputedBeginningBalance,
    autoReceiptRows,
    manualReceipts,
    addManualReceipt,
    updateManualReceipt,
    removeManualReceipt,
    receiptTotals,
    totalCashCollection,
    totalCashOnHand,
    deposits: effectiveDeposits,
    banks,
    addDeposit,
    updateDeposit,
    setDepositBank,
    removeDeposit,
    totalDeposited,
    balanceUndeposited,
    attachments: effectiveAttachments,
    uploadingAttachment,
    handleUploadAttachment,
    handleDeleteAttachment,
    isSaved,
    handleSave,
    preview,
    handleView,
    handleExportExcel,
    handleExportPdf,
    handleExportWord,
    preparedByDisplay
  }
}
