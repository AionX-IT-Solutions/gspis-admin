import { useState } from 'react'
import type { PrintQueueProblem, SilentPrintResult } from '../../../../shared/printing-types'

const QUEUE_PROBLEM_MESSAGE: Record<PrintQueueProblem, string> = {
  busy: 'receipts.toast.printerBusy',
  offline: 'receipts.toast.printerOffline',
  still_queued: 'receipts.toast.printStillQueued'
}

/** The message for a failed print: what the queue says when it held the print back, otherwise the
 *  screen's own. */
export function printFailureKey(result: SilentPrintResult, fallbackKey: string): string {
  return result.queueProblem ? QUEUE_PROBLEM_MESSAGE[result.queueProblem] : fallbackKey
}

/** Which print is running on a screen, so its button can spin and nothing can send a second copy
 *  meanwhile: a silent print takes a few seconds with nothing else on screen to show for it. A
 *  print that throws comes back as a failed result, so callers report every failure the same way
 *  and the button always comes back. */
export function usePrintJob() {
  const [printingId, setPrintingId] = useState<string | null>(null)

  async function runPrint(
    id: string,
    print: () => Promise<SilentPrintResult>
  ): Promise<SilentPrintResult> {
    setPrintingId(id)
    try {
      return await print()
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    } finally {
      setPrintingId(null)
    }
  }

  return { printingId, runPrint }
}
