import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useAppStore } from '@/app/store/app.store'
import { todayLocalIso } from '@/shared/lib/utils'
import { useReceiptFields } from '@/shared/hooks/useReceiptFields'
import type { ReceiptBreakdownLine, ReceiptKind, ReceiptRecord } from '@/shared/types/receipt.types'
import { useCouncilBoardRegistrationStore } from '../store/councilBoardRegistration.store'
import {
  PRESIDENT_POSITION,
  allocationGrandTotal,
  type CouncilBoardRegistration
} from '../types/councilBoardRegistration.types'

// The Acknowledgment Receipt booklet's fixed row list (shared/lib/receiptCategories.ts) has an
// exact "Council Board Members" row, so — like Associate Member — no free-text "Others" line.
const AR_CATEGORY = 'Council Board Members'

/** Who paid, by default — the filing's President row, else the council itself. */
function defaultPayor(registration: CouncilBoardRegistration | null): string {
  if (!registration) return ''
  const president = registration.board.find(
    (p) => PRESIDENT_POSITION.test(p.position) && p.name.trim()
  )
  return president?.name.trim() || registration.councilName.trim()
}

/** Council Board's "Record Payment" flow — the Associate Member pair's shape, for the filing's
 *  own ALLOCATION Grand Total. The amount isn't typed here: the ALLOCATION lines on the form are
 *  the one place it's set (their rates aren't settled yet), so the receipt always matches the
 *  printed form. There's no applicant, so the payor is a field of its own. */
export function useRecordCouncilBoardPaymentModal(
  open: boolean,
  onOpenChange: (open: boolean) => void,
  registration: CouncilBoardRegistration | null,
  initialReceiptType?: ReceiptKind
) {
  const { t } = useTranslation()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const currentUser = useAppStore((s) => s.currentUser)
  const canManage = hasPermission('manage:councilBoardRegistration')
  const updateRegistration = useCouncilBoardRegistrationStore((s) => s.updateRegistration)
  const [form, setForm] = useState({ date: todayLocalIso(), paidByName: '' })
  // Always the Acknowledgment Receipt booklet unless told otherwise — same default as the
  // single-applicant modules' own Record Payment forms.
  const receiptFields = useReceiptFields({}, open, initialReceiptType ?? 'acknowledgment_receipt')

  useEffect(() => {
    if (!open) return
    setForm({ date: todayLocalIso(), paidByName: defaultPayor(registration) })
  }, [open, registration])

  const totalAmount = registration ? allocationGrandTotal(registration.allocation) : 0

  const officialReceiptLines: ReceiptBreakdownLine[] =
    totalAmount > 0
      ? [{ label: t('councilBoardRegistration.payment.feeLabel'), amount: totalAmount }]
      : []

  useEffect(() => {
    receiptFields.autoFillBreakdown({ [AR_CATEGORY]: totalAmount }, { label: '', amount: 0 })
    // `open` re-fills the "Council Board Members" row after the fields reset on open — the same
    // filing reopened has the same total, so this effect wouldn't otherwise re-run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalAmount, open])

  function handleSubmit() {
    if (!canManage || !registration) return
    if (totalAmount <= 0) {
      toast.error(t('councilBoardRegistration.payment.toast.amountRequired'))
      return
    }
    if (!form.paidByName.trim()) {
      toast.error(t('councilBoardRegistration.payment.toast.paidByRequired'))
      return
    }
    const receiptLines =
      receiptFields.receiptType === 'acknowledgment_receipt'
        ? receiptFields.buildAcknowledgmentLines()
        : officialReceiptLines
    if (receiptLines.length === 0) {
      toast.error(t('receipts.toast.breakdownRequired'))
      return
    }
    const collected = receiptLines.reduce((s, l) => s + l.amount, 0)
    if (Math.abs(collected - totalAmount) > 0.01) {
      toast.error(t('receipts.toast.breakdownMismatch'))
      return
    }

    const receipt: ReceiptRecord = {
      receiptType: receiptFields.receiptType,
      receiptNumber: receiptFields.receiptNumber,
      date: new Date(form.date).toISOString(),
      referenceNote: `Council Board — ${registration.councilName} (${registration.schoolYear})`,
      payorName: form.paidByName.trim(),
      tin: receiptFields.tin.trim() || undefined,
      address: receiptFields.address.trim() || undefined,
      businessStyle: receiptFields.businessStyle.trim() || undefined,
      modeOfPayment: receiptFields.modeOfPayment,
      lines: receiptLines,
      cashierName: currentUser?.fullName ?? 'Cashier'
    }

    updateRegistration(registration.id, {
      arNumber: receipt.receiptNumber,
      arDate: form.date,
      processedByName: currentUser?.fullName ?? 'Cashier',
      receipt
    })

    toast.success(t('councilBoardRegistration.payment.toast.recorded'))

    onOpenChange(false)
  }

  return { form, setForm, totalAmount, officialReceiptLines, receiptFields, handleSubmit }
}
