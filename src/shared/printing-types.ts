export interface PrinterInfo {
  name: string
  displayName: string
  isDefault: boolean
}

/** The Council's own pre-printed booklets the app can fill in. */
export type PreprintedForm = 'service_invoice' | 'acknowledgment_receipt' | 'sales_invoice'

/** One booklet's real page and how it sits in the printer, set per PC since every printer feeds
 *  paper slightly differently. */
export interface FormCalibration {
  /** The real page size — every blank's position scales with it. */
  widthMm: number
  heightMm: number
  /** Nudges everything printed: +x right, +y down. */
  xMm: number
  yMm: number
}

export const DEFAULT_FORM_CALIBRATION: Record<PreprintedForm, FormCalibration> = {
  service_invoice: { widthMm: 203, heightMm: 140, xMm: 0, yMm: 0 },
  acknowledgment_receipt: { widthMm: 116.5, heightMm: 168, xMm: 0, yMm: 0 },
  sales_invoice: { widthMm: 108.7, heightMm: 197, xMm: 0, yMm: 0 }
}

export interface PrinterConfig {
  /** null = use the system's default printer. */
  deviceName: string | null
  autoPrintReceipt: boolean
  /** The Council's own pre-printed booklet page is loaded in the printer — print only the
   *  filled-in details onto its blanks, not the whole receipt design. */
  preprintedReceipts: boolean
  formCalibration: Record<PreprintedForm, FormCalibration>
}

export interface SilentPrintRequest {
  html: string
  deviceName?: string | null
  /** Print quality. Unset = the printer driver's own default. */
  dpi?: { horizontal: number; vertical: number }
}

/** Why the Windows queue held a print back. Only one print is ever in the queue, so jobs can't
 *  pile up behind a printer that's off or busy and come out later on whatever sheet is loaded. */
export type PrintQueueProblem = 'busy' | 'offline' | 'still_queued'

export interface SilentPrintResult {
  ok: boolean
  error?: string
  queueProblem?: PrintQueueProblem
}
