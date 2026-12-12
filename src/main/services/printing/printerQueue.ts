import { execFile } from 'node:child_process'
import log from 'electron-log'

export interface PrinterQueueState {
  offline: boolean
  jobs: number
}

const POWERSHELL_TIMEOUT_MS = 10_000

// The printer's name reaches these scripts through the environment, never pasted into them, so
// no name can break or change what they do.
const SETUP = `
$ProgressPreference = 'SilentlyContinue'
$name = $env:GSPIS_PRINTER
function Get-QueuedJobs {
  @(Get-CimInstance Win32_PrintJob | Where-Object { $_.Name.StartsWith($name + ', ') }).Count
}
`

// WorkOffline is the status that matched a switched-off LX-310: Get-Printer's PrinterStatus still
// said Normal, and System.Printing's IsOffline said false.
const READ_STATE = `${SETUP}
$printer = Get-CimInstance Win32_Printer | Where-Object { $_.Name -eq $name } | Select-Object -First 1
if (-not $printer) { exit 2 }
@{ offline = [bool]$printer.WorkOffline; jobs = (Get-QueuedJobs) } | ConvertTo-Json -Compress
`

const WAIT_FOR_EMPTY = `${SETUP}
$deadline = (Get-Date).AddMilliseconds([int]$env:GSPIS_WAIT_MS)
do {
  if ((Get-QueuedJobs) -eq 0) { 'empty'; exit 0 }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)
'waiting'
`

function runPowerShell(
  script: string,
  env: Record<string, string>,
  timeout: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        Buffer.from(script, 'utf16le').toString('base64')
      ],
      { env: { ...process.env, ...env }, timeout, windowsHide: true },
      (error, stdout) => (error ? reject(error) : resolve(stdout.trim()))
    )
  })
}

/** Whether the printer is off and how many jobs are waiting, or null when Windows can't say, since
 *  printing must never stop just because this check couldn't run. */
export async function readPrinterQueue(printerName: string): Promise<PrinterQueueState | null> {
  try {
    const output = await runPowerShell(
      READ_STATE,
      { GSPIS_PRINTER: printerName },
      POWERSHELL_TIMEOUT_MS
    )
    const { offline, jobs } = JSON.parse(output) as PrinterQueueState
    return { offline, jobs }
  } catch (err) {
    log.warn('[printer] Could not read the print queue:', err)
    return null
  }
}

/** Waits until nothing is left in the printer's queue. False means something still is after
 *  `timeoutMs`. A failed check counts as empty, to avoid reporting a stuck job nobody saw. */
export async function waitForEmptyQueue(printerName: string, timeoutMs: number): Promise<boolean> {
  try {
    const output = await runPowerShell(
      WAIT_FOR_EMPTY,
      { GSPIS_PRINTER: printerName, GSPIS_WAIT_MS: String(timeoutMs) },
      timeoutMs + POWERSHELL_TIMEOUT_MS
    )
    return output === 'empty'
  } catch (err) {
    log.warn('[printer] Could not watch the print queue:', err)
    return true
  }
}
