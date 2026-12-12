import { BrowserWindow } from 'electron'
import log from 'electron-log'
import * as printerConfigStore from './printerConfigStore'
import { readPrinterQueue, waitForEmptyQueue } from './printerQueue'
import type {
  PrinterConfig,
  PrinterInfo,
  SilentPrintRequest,
  SilentPrintResult
} from '../../../shared/printing-types'

/** How long a print waits for its job to leave the queue. A receipt takes well under this, so
 *  longer means the printer needs attention, such as a sheet to feed. */
const PRINT_WAIT_MS = 60_000

let printRunning = false

/**
 * Prints via a hidden BrowserWindow rather than the visible one — this lets checkout
 * silently push a job to the configured receipt printer without stealing focus or
 * showing the OS print dialog. The physical cash drawer (wired into the printer's
 * RJ11/RJ12 port) is opened by the printer's own Windows driver whenever it receives a
 * print job — configured once in that driver's Properties, not something this app
 * controls directly — so a successful silent print is also what pops the drawer.
 */
async function sendToPrinter(request: SilentPrintRequest): Promise<SilentPrintResult> {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })

  try {
    await win.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(request.html)}`)
  } catch (err) {
    if (!win.isDestroyed()) win.destroy()
    const error = err instanceof Error ? err.message : String(err)
    log.error('[printer] Failed to load receipt HTML for printing:', error)
    return { ok: false, error }
  }

  return new Promise((resolve) => {
    win.webContents.print(
      {
        silent: true,
        printBackground: true,
        margins: { marginType: 'none' },
        ...(request.deviceName ? { deviceName: request.deviceName } : {}),
        ...(request.dpi ? { dpi: request.dpi } : {})
      },
      (success, failureReason) => {
        if (!win.isDestroyed()) win.close()
        if (!success) log.error('[printer] Silent print failed:', failureReason)
        resolve(success ? { ok: true } : { ok: false, error: failureReason })
      }
    )
  })
}

async function listPrinters(): Promise<PrinterInfo[]> {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) return []
  const printers = await win.webContents.getPrintersAsync()
  return printers.map((p) => ({ name: p.name, displayName: p.displayName, isDefault: p.isDefault }))
}

/**
 * Every print in the app comes through here, whichever screen it started on, and only one is ever
 * in the Windows queue. Nothing is sent while the printer is off or another job is waiting, and a
 * print counts as running until its job has left the queue, which is what its button spins for.
 */
async function silentPrint(request: SilentPrintRequest): Promise<SilentPrintResult> {
  if (printRunning) return { ok: false, queueProblem: 'busy' }
  printRunning = true
  try {
    const printerName = request.deviceName || (await listPrinters()).find((p) => p.isDefault)?.name
    const queue = printerName ? await readPrinterQueue(printerName) : null
    if (queue?.offline) return { ok: false, queueProblem: 'offline' }
    if (queue && queue.jobs > 0) return { ok: false, queueProblem: 'busy' }

    const result = await sendToPrinter(request)
    if (result.ok && printerName && !(await waitForEmptyQueue(printerName, PRINT_WAIT_MS))) {
      return { ok: false, queueProblem: 'still_queued' }
    }
    return result
  } finally {
    printRunning = false
  }
}

export const printerService = {
  listPrinters,
  getConfig: (): PrinterConfig => printerConfigStore.getConfig(),
  saveConfig: (patch: Partial<PrinterConfig>): PrinterConfig =>
    printerConfigStore.saveConfig(patch),
  silentPrint
}
