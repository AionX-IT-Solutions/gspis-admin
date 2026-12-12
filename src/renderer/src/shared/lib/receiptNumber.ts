import type { ReceiptKind } from '@/shared/types/receipt.types'

const PREFIX: Record<ReceiptKind, string> = {
  service_invoice: 'SI',
  acknowledgment_receipt: 'AR'
}

/** The system's own number for a receipt, since the booklet's printed serial is no longer typed
 *  in. Letters keep it from being mistaken for that serial. It still has to exist and differ per
 *  receipt, here and in gspis-app: a filing counts as paid by having an AR number, and the
 *  Payments page groups rows by receipt number. */
export function generateReceiptNumber(kind: ReceiptKind): string {
  return `${PREFIX[kind]}-${Date.now().toString(36).toUpperCase()}`
}
