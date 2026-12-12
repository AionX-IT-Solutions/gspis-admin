import { beforeEach, describe, expect, it, vi } from 'vitest'
import { printerService } from '../../main/services/printing/PrinterService'
import { readPrinterQueue, waitForEmptyQueue } from '../../main/services/printing/printerQueue'

const { print, printers } = vi.hoisted(() => ({
  print: vi.fn(),
  printers: { list: [] as { name: string; displayName: string; isDefault: boolean }[] }
}))

vi.mock('electron', () => {
  class BrowserWindow {
    static getAllWindows() {
      return [new BrowserWindow()]
    }
    webContents = { print, getPrintersAsync: async () => printers.list }
    loadURL = async () => undefined
    isDestroyed = () => false
    close = () => undefined
    destroy = () => undefined
  }
  return { BrowserWindow, app: { getPath: () => '' } }
})

vi.mock('electron-log', () => ({ default: { error: vi.fn(), warn: vi.fn() } }))

vi.mock('../../main/services/printing/printerQueue', () => ({
  readPrinterQueue: vi.fn(),
  waitForEmptyQueue: vi.fn()
}))

const request = { html: '<p>receipt</p>', deviceName: 'EPSON LX-310' }
const idle = { offline: false, jobs: 0 }

type PrintDone = (success: boolean, reason: string) => void

/** Makes the printer take the job straight away, or as told. */
function printerAnswers(success = true, reason = '') {
  print.mockImplementation((_options: unknown, done: PrintDone) => done(success, reason))
}

beforeEach(() => {
  vi.clearAllMocks()
  printers.list = []
  printerAnswers()
  vi.mocked(readPrinterQueue).mockResolvedValue(idle)
  vi.mocked(waitForEmptyQueue).mockResolvedValue(true)
})

describe('one print in the queue at a time', () => {
  it('sends nothing while the printer is off', async () => {
    vi.mocked(readPrinterQueue).mockResolvedValue({ offline: true, jobs: 0 })

    await expect(printerService.silentPrint(request)).resolves.toEqual({
      ok: false,
      queueProblem: 'offline'
    })
    expect(print).not.toHaveBeenCalled()
  })

  it('sends nothing while another job is still in the Windows queue', async () => {
    vi.mocked(readPrinterQueue).mockResolvedValue({ offline: false, jobs: 1 })

    await expect(printerService.silentPrint(request)).resolves.toEqual({
      ok: false,
      queueProblem: 'busy'
    })
    expect(print).not.toHaveBeenCalled()
  })

  it('turns away a second print from any screen while the first is running', async () => {
    let finishFirst!: PrintDone
    print.mockImplementation((_options: unknown, done: PrintDone) => {
      finishFirst = done
    })

    const first = printerService.silentPrint(request)
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1))

    await expect(printerService.silentPrint(request)).resolves.toEqual({
      ok: false,
      queueProblem: 'busy'
    })
    expect(print).toHaveBeenCalledTimes(1)

    finishFirst(true, '')
    await expect(first).resolves.toEqual({ ok: true })
  })

  it('counts a print as running until its job has left the queue', async () => {
    let queueEmptied!: (empty: boolean) => void
    vi.mocked(waitForEmptyQueue).mockReturnValue(
      new Promise((resolve) => {
        queueEmptied = resolve
      })
    )

    const first = printerService.silentPrint(request)
    await vi.waitFor(() => expect(waitForEmptyQueue).toHaveBeenCalled())
    expect(vi.mocked(waitForEmptyQueue).mock.calls[0][0]).toBe('EPSON LX-310')

    await expect(printerService.silentPrint(request)).resolves.toMatchObject({
      queueProblem: 'busy'
    })

    queueEmptied(true)
    await expect(first).resolves.toEqual({ ok: true })
  })

  it('says so when the job is still queued after the wait', async () => {
    vi.mocked(waitForEmptyQueue).mockResolvedValue(false)

    await expect(printerService.silentPrint(request)).resolves.toEqual({
      ok: false,
      queueProblem: 'still_queued'
    })
  })

  it('takes the next print once the last one is done', async () => {
    await printerService.silentPrint(request)
    await expect(printerService.silentPrint(request)).resolves.toEqual({ ok: true })
    expect(print).toHaveBeenCalledTimes(2)
  })

  it('takes the next print after one that failed', async () => {
    printerAnswers(false, 'Print job failed')
    await printerService.silentPrint(request)

    printerAnswers()
    await expect(printerService.silentPrint(request)).resolves.toEqual({ ok: true })
  })
})

describe('around the queue check', () => {
  it('still prints when Windows cannot be asked', async () => {
    vi.mocked(readPrinterQueue).mockResolvedValue(null)

    await expect(printerService.silentPrint(request)).resolves.toEqual({ ok: true })
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('checks the default printer when none is chosen', async () => {
    printers.list = [
      { name: 'OneNote', displayName: 'OneNote', isDefault: false },
      { name: 'EPSON LX-310', displayName: 'EPSON LX-310', isDefault: true }
    ]

    await printerService.silentPrint({ ...request, deviceName: null })

    expect(readPrinterQueue).toHaveBeenCalledWith('EPSON LX-310')
    expect(waitForEmptyQueue).toHaveBeenCalled()
  })

  it('does not wait on a queue when the print itself failed', async () => {
    printerAnswers(false, 'Invalid printer settings')

    await expect(printerService.silentPrint(request)).resolves.toEqual({
      ok: false,
      error: 'Invalid printer settings'
    })
    expect(waitForEmptyQueue).not.toHaveBeenCalled()
  })
})
