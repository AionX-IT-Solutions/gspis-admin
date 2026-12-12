import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readPrinterQueue, waitForEmptyQueue } from '../../main/services/printing/printerQueue'

vi.mock('node:child_process', () => {
  const execFile = vi.fn()
  return { execFile, default: { execFile } }
})
vi.mock('electron-log', () => ({ default: { warn: vi.fn() } }))

type Finished = (error: Error | null, stdout: string, stderr: string) => void

/** Makes PowerShell answer with this output, or fail. */
function powershellAnswers(stdout: string, error: Error | null = null) {
  vi.mocked(execFile).mockImplementation(((...args: unknown[]) => {
    ;(args[args.length - 1] as Finished)(error, stdout, '')
  }) as never)
}

/** What was actually handed to PowerShell on the last run. */
function lastRun() {
  const [file, args, options] = vi.mocked(execFile).mock.calls.at(-1) as unknown as [
    string,
    string[],
    { env: Record<string, string>; timeout: number }
  ]
  return {
    file,
    options,
    script: Buffer.from(args[args.length - 1], 'base64').toString('utf16le')
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('reading the Windows queue', () => {
  it('reads whether the printer is off and how many jobs are waiting', async () => {
    powershellAnswers('{"jobs":2,"offline":false}\r\n')
    await expect(readPrinterQueue('EPSON LX-310')).resolves.toEqual({ offline: false, jobs: 2 })
  })

  it('asks about WorkOffline, the only status that matched a switched-off printer here', async () => {
    powershellAnswers('{"jobs":0,"offline":true}')
    await readPrinterQueue('EPSON LX-310')
    expect(lastRun().script).toContain('WorkOffline')
  })

  it('keeps the printer name out of the script, so no name can break or change it', async () => {
    powershellAnswers('{"jobs":0,"offline":false}')
    await readPrinterQueue("Ana's '; Remove-Item C:\\ -Recurse #")

    const { script, options } = lastRun()
    expect(script).not.toContain('Remove-Item')
    expect(options.env.GSPIS_PRINTER).toBe("Ana's '; Remove-Item C:\\ -Recurse #")
  })

  it('gives up rather than hold up the print forever', async () => {
    powershellAnswers('{"jobs":0,"offline":false}')
    await readPrinterQueue('EPSON LX-310')
    expect(lastRun().options.timeout).toBeGreaterThan(0)
  })

  it('has no answer when PowerShell fails', async () => {
    powershellAnswers('', new Error('spawn powershell.exe ENOENT'))
    await expect(readPrinterQueue('EPSON LX-310')).resolves.toBeNull()
  })

  it('has no answer when the output makes no sense', async () => {
    powershellAnswers('not json')
    await expect(readPrinterQueue('EPSON LX-310')).resolves.toBeNull()
  })
})

describe('waiting for the queue to empty', () => {
  it('says so when the job has left', async () => {
    powershellAnswers('empty\r\n')
    await expect(waitForEmptyQueue('EPSON LX-310', 5000)).resolves.toBe(true)
  })

  it('says so when the job is still there', async () => {
    powershellAnswers('waiting\r\n')
    await expect(waitForEmptyQueue('EPSON LX-310', 5000)).resolves.toBe(false)
  })

  it('tells the script how long to wait and stops it soon after', async () => {
    powershellAnswers('empty')
    await waitForEmptyQueue('EPSON LX-310', 5000)

    const { options } = lastRun()
    expect(options.env.GSPIS_WAIT_MS).toBe('5000')
    expect(options.timeout).toBeGreaterThan(5000)
  })

  it('does not report a stuck job it cannot see', async () => {
    powershellAnswers('', new Error('spawn powershell.exe ENOENT'))
    await expect(waitForEmptyQueue('EPSON LX-310', 5000)).resolves.toBe(true)
  })
})
