import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ReceiptPrinterSection } from '@/features/settings/components/ReceiptPrinterSection'
import { DEFAULT_FORM_CALIBRATION, type PrinterConfig } from '../../shared/printing-types'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))

vi.mock('@/app/hooks/useToast', () => ({ useToast: () => toast }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').pop() })
}))

const saved: PrinterConfig = {
  deviceName: 'EPSON LX-310',
  autoPrintReceipt: false,
  preprintedReceipts: true,
  formCalibration: DEFAULT_FORM_CALIBRATION
}

const printer = {
  list: vi.fn(),
  getConfig: vi.fn(),
  saveConfig: vi.fn(),
  silentPrint: vi.fn()
}

async function renderLoaded(config: Partial<PrinterConfig> = saved) {
  printer.getConfig.mockResolvedValue(config)
  render(<ReceiptPrinterSection />)
  await waitFor(() => expect(screen.getAllByText('alignmentTestButton')).toHaveLength(3))
}

beforeEach(() => {
  vi.clearAllMocks()
  printer.list.mockResolvedValue([])
  printer.silentPrint.mockResolvedValue({ ok: true })
  Object.assign(window.api, { printer })
})

describe('Receipt & Invoice Printer settings', () => {
  it('offers a Test Print and calibration for all three booklets', async () => {
    await renderLoaded()
    expect(screen.getByText('acknowledgmentReceipt')).toBeTruthy()
    expect(screen.getByText('serviceInvoice')).toBeTruthy()
    expect(screen.getByText('salesInvoice')).toBeTruthy()
    expect(screen.getAllByRole('spinbutton')).toHaveLength(12)
  })

  it('saves a corrected page size for that booklet alone', async () => {
    await renderLoaded()
    // Four fields per booklet, and the Service Invoice is the second booklet listed.
    const serviceInvoiceWidth = screen.getAllByRole('spinbutton')[4]
    expect(serviceInvoiceWidth).toHaveValue(203)

    fireEvent.change(serviceInvoiceWidth, { target: { value: '212.5' } })

    expect(printer.saveConfig).toHaveBeenCalledWith({
      formCalibration: {
        ...DEFAULT_FORM_CALIBRATION,
        service_invoice: { ...DEFAULT_FORM_CALIBRATION.service_invoice, widthMm: 212.5 }
      }
    })
  })

  it('test-prints the chosen booklet with no custom paper size', async () => {
    await renderLoaded()
    fireEvent.click(screen.getAllByText('alignmentTestButton')[2])

    await waitFor(() => expect(printer.silentPrint).toHaveBeenCalledTimes(1))
    const request = printer.silentPrint.mock.calls[0][0]
    expect(request.deviceName).toBe('EPSON LX-310')
    expect(request.html).toContain('SAMPLE ITEM 10')
    expect(request).not.toHaveProperty('pageSize')
  })

  it('spins the running Test Print and holds the other print buttons', async () => {
    let finish!: (result: { ok: boolean }) => void
    printer.silentPrint.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    await renderLoaded()

    const [first, second, third] = screen
      .getAllByText('alignmentTestButton')
      .map((label) => label.closest('button') as HTMLButtonElement)
    const sendTest = screen.getByText('testButton').closest('button')
    fireEvent.click(third)

    await waitFor(() => expect(third.querySelector('svg')).not.toBeNull())
    expect(third).toBeDisabled()
    expect(first.querySelector('svg')).toBeNull()
    expect(first).toBeDisabled()
    expect(second).toBeDisabled()
    expect(sendTest).toBeDisabled()

    finish({ ok: true })
    await waitFor(() => expect(third).toBeEnabled())
    expect(third.querySelector('svg')).toBeNull()
  })

  it('says why a test print was held back', async () => {
    printer.silentPrint.mockResolvedValue({ ok: false, queueProblem: 'offline' })
    await renderLoaded()

    fireEvent.click(screen.getAllByText('alignmentTestButton')[0])

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('printerOffline'))
  })

  it('says the same on Send Test Print', async () => {
    printer.silentPrint.mockResolvedValue({ ok: false, queueProblem: 'busy' })
    await renderLoaded()

    fireEvent.click(screen.getByText('testButton'))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('printerBusy'))
  })

  it('keeps the printer driver error on any other failure', async () => {
    printer.silentPrint.mockResolvedValue({ ok: false, error: 'Invalid printer settings' })
    await renderLoaded()

    fireEvent.click(screen.getByText('testButton'))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('testFailure'))
  })

  it('spins Send Test Print while it runs', async () => {
    let finish!: (result: { ok: boolean }) => void
    printer.silentPrint.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    await renderLoaded()

    const sendTest = screen.getByText('testButton').closest('button') as HTMLButtonElement
    fireEvent.click(sendTest)

    await waitFor(() => expect(sendTest.querySelector('svg')).not.toBeNull())
    expect(sendTest).toBeDisabled()

    finish({ ok: true })
    await waitFor(() => expect(sendTest).toBeEnabled())
  })

  it('still loads when a main process from before this setting sends no calibration', async () => {
    await renderLoaded({ deviceName: null, autoPrintReceipt: true, preprintedReceipts: true })
    expect(screen.getAllByRole('spinbutton')).toHaveLength(12)
  })
})
