import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { usePrintJob } from '@/shared/hooks/usePrintJob'
import { printReceipt } from '@/shared/lib/receiptPrint'
import { Payments } from '@/features/payments/pages/Payments'
import { useHonoraryMemberStore } from '@/features/honoraryMember/store/honoraryMember.store'
import { useHonoraryMemberRegistrationStore } from '@/features/honoraryMember/store/honoraryMemberRegistration.store'
import { Vouchers } from '@/features/vouchers/pages/Vouchers'
import { useVouchersStore } from '@/features/vouchers/store/vouchers.store'
import { POS } from '@/features/pos/pages/POS'
import { silentPrintReceipt } from '@/features/pos/lib/receipt'
import { usePOSStore } from '@/features/pos/store/pos.store'
import type { CartLine, Sale } from '@/features/pos/types/pos.types'
import { PrintBookingReceiptModal } from '@/features/rentals/components/PrintBookingReceiptModal'
import type { BookingRow } from '@/features/rentals/hooks/useRentals'
import en from '@/i18n/locales/en'
import tl from '@/i18n/locales/tl'
import type { ReceiptRecord } from '@/shared/types/receipt.types'
import type { SilentPrintResult } from '../../shared/printing-types'

const { t, toast } = vi.hoisted(() => ({
  t: (key: string) => key,
  toast: { success: vi.fn(), error: vi.fn() }
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t, i18n: { language: 'en' } })
}))

vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn()
}))

vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('@/app/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))
vi.mock('@/shared/hooks/useSkeletonLoading', () => ({ useSkeletonLoading: () => false }))
vi.mock('@/shared/hooks/usePrinterDeviceName', () => ({ usePrinterDeviceName: () => null }))
vi.mock('@/shared/lib/receiptPrint', () => ({ printReceipt: vi.fn() }))
vi.mock('@/features/pos/lib/receipt', () => ({ silentPrintReceipt: vi.fn() }))

/** A print that only finishes when the test says so. */
function pendingPrint() {
  let finish!: (result: SilentPrintResult) => void
  const promise = new Promise<SilentPrintResult>((resolve) => {
    finish = resolve
  })
  return { promise, finish }
}

const button = (element: HTMLElement) => element.closest('button') as HTMLButtonElement

/** Button swaps its left icon for the spinner, so a spinning print button has lost its printer. */
function expectSpinning(element: HTMLElement) {
  expect(button(element)).toBeDisabled()
  expect(button(element).querySelector('.lucide-printer')).toBeNull()
  expect(button(element).querySelector('svg')).not.toBeNull()
}

function expectIdle(element: HTMLElement) {
  expect(button(element)).toBeEnabled()
  expect(button(element).querySelector('.lucide-printer')).not.toBeNull()
}

const receipt: ReceiptRecord = {
  receiptType: 'acknowledgment_receipt',
  receiptNumber: 'AR-ONE',
  date: '2026-11-07T00:00:00.000Z',
  payorName: 'Ana Reyes',
  modeOfPayment: 'cash',
  lines: [{ label: 'Honorary Member', amount: 150 }],
  cashierName: 'Cashier'
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('usePrintJob', () => {
  it('names what is printing until it finishes', async () => {
    const job = pendingPrint()
    const { result } = renderHook(() => usePrintJob())

    let printed: Promise<SilentPrintResult>
    act(() => {
      printed = result.current.runPrint('row-1', () => job.promise)
    })
    expect(result.current.printingId).toBe('row-1')

    await act(async () => {
      job.finish({ ok: true })
      await printed
    })
    expect(result.current.printingId).toBeNull()
  })

  it('hands back a failure when printing throws, so the button comes back', async () => {
    const { result } = renderHook(() => usePrintJob())

    let outcome: SilentPrintResult | undefined
    await act(async () => {
      outcome = await result.current.runPrint('row-1', () =>
        Promise.reject(new Error('Printer bridge lost'))
      )
    })

    expect(outcome).toEqual({ ok: false, error: 'Printer bridge lost' })
    expect(result.current.printingId).toBeNull()
  })
})

describe('Payments', () => {
  function seedTwoPaidFilings() {
    const paid = (id: string, memberId: string) => ({
      id,
      honoraryMemberId: memberId,
      schoolYear: '2026-2027',
      dateApplied: '2026-11-01',
      arNumber: `AR-${id}`,
      arDate: '2026-11-07',
      membershipFeeTotal: 150,
      membershipFeeCouncilShare: 60,
      receipt: { ...receipt, receiptNumber: `AR-${id}` }
    })
    useHonoraryMemberStore.setState({
      members: [
        { id: 'm1', firstName: 'Ana', lastName: 'Reyes' },
        { id: 'm2', firstName: 'Bea', lastName: 'Cruz' }
      ] as never
    })
    useHonoraryMemberRegistrationStore.setState({
      registrations: [paid('r1', 'm1'), paid('r2', 'm2')] as never
    })
  }

  function renderPayments() {
    render(
      <MemoryRouter>
        <Payments />
      </MemoryRouter>
    )
  }

  it('spins the reprinted row and holds the others until it finishes', async () => {
    seedTwoPaidFilings()
    const job = pendingPrint()
    vi.mocked(printReceipt).mockReturnValue(job.promise)
    renderPayments()

    const [first, second] = screen.getAllByTitle('receipts.printButton')
    fireEvent.click(first)

    await waitFor(() => expectSpinning(first))
    expect(button(second)).toBeDisabled()
    expect(button(second).querySelector('.lucide-printer')).not.toBeNull()

    await act(async () => job.finish({ ok: true }))
    expectIdle(first)
    expectIdle(second)
  })

  it('stays on the council share receipt until it has printed', async () => {
    seedTwoPaidFilings()
    const job = pendingPrint()
    vi.mocked(printReceipt).mockReturnValue(job.promise)
    renderPayments()

    fireEvent.click(screen.getAllByTitle('payments.table.printAndRecordCouncilShare')[0])
    const record = await screen.findByText('receipts.councilShareReceipt.recordAndPrint')
    fireEvent.click(record)

    // Recorded first: nothing that happens at the printer can lose the receipt.
    await waitFor(() =>
      expect(
        useHonoraryMemberRegistrationStore
          .getState()
          .registrations.some((r) => r.councilShareReceipt)
      ).toBe(true)
    )
    expect(button(record)).toBeDisabled()
    expect(button(record).querySelector('svg')).not.toBeNull()
    expect(screen.getByText('common.cancel').closest('button')).toBeDisabled()

    await act(async () => job.finish({ ok: true }))
    await waitFor(() =>
      expect(screen.queryByText('receipts.councilShareReceipt.recordAndPrint')).toBeNull()
    )
  })

  it('says the printer is off instead of the general print failure', async () => {
    seedTwoPaidFilings()
    vi.mocked(printReceipt).mockResolvedValue({ ok: false, queueProblem: 'offline' })
    renderPayments()

    fireEvent.click(screen.getAllByTitle('receipts.printButton')[0])

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('receipts.toast.printerOffline'))
  })

  it('tells the council share screen the same, after recording it', async () => {
    seedTwoPaidFilings()
    vi.mocked(printReceipt).mockResolvedValue({ ok: false, queueProblem: 'busy' })
    renderPayments()

    fireEvent.click(screen.getAllByTitle('payments.table.printAndRecordCouncilShare')[0])
    fireEvent.click(await screen.findByText('receipts.councilShareReceipt.recordAndPrint'))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('receipts.toast.printerBusy'))
  })
})

describe('Vouchers', () => {
  const approved = (id: string) => ({
    id,
    voucherNumber: `JV-${id}`,
    voucherType: 'journal_voucher',
    date: '2026-11-07',
    modeOfPayment: 'cash',
    payee: 'Ana Reyes',
    particulars: 'Membership',
    amount: 100,
    accountLines: [{ account: 'Cash', debit: 0, credit: 100 }],
    status: 'approved',
    createdBy: 'Cashier',
    createdAt: '2026-11-07T00:00:00.000Z'
  })

  it('says another print is still queued instead of the general print failure', async () => {
    useVouchersStore.setState({ vouchers: [approved('v1')] as never })
    vi.mocked(printReceipt).mockResolvedValue({ ok: false, queueProblem: 'busy' })
    render(
      <MemoryRouter>
        <Vouchers />
      </MemoryRouter>
    )

    fireEvent.click(screen.getByTitle('receipts.printButton'))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('receipts.toast.printerBusy'))
  })

  it('spins the printing row and holds the others until it finishes', async () => {
    useVouchersStore.setState({ vouchers: [approved('v1'), approved('v2')] as never })
    const job = pendingPrint()
    vi.mocked(printReceipt).mockReturnValue(job.promise)
    render(
      <MemoryRouter>
        <Vouchers />
      </MemoryRouter>
    )

    const [first, second] = screen.getAllByTitle('receipts.printButton')
    fireEvent.click(first)

    await waitFor(() => expectSpinning(first))
    expect(button(second)).toBeDisabled()

    await act(async () => job.finish({ ok: true }))
    await waitFor(() => expect(screen.getAllByTitle('receipts.reprintButton').length).toBe(1))
    expect(screen.getAllByTitle('receipts.printButton')).toHaveLength(1)
    screen
      .getAllByTitle(/receipts\.(re)?printButton/)
      .forEach((element) => expect(button(element)).toBeEnabled())
  })
})

describe('POS', () => {
  const printer = {
    list: vi.fn(),
    getConfig: vi.fn(),
    saveConfig: vi.fn(),
    silentPrint: vi.fn()
  }

  beforeEach(() => {
    printer.getConfig.mockResolvedValue({ deviceName: null, autoPrintReceipt: true })
    Object.assign(window.api, { printer })
    usePOSStore.setState({ products: [], members: [], sales: [], cart: [] })
  })

  it('offers no Void or Delete on a sale rung up on the phone', async () => {
    usePOSStore.setState({
      sales: [
        {
          id: 's9',
          saleNumber: 'ORD-0009',
          createdAt: '2026-11-07T00:00:00.000Z',
          items: [],
          subtotal: 100,
          discountAmount: 0,
          totalAmount: 100,
          paymentMethod: 'cash',
          cashierName: 'Cashier',
          fromMobile: true
        } as unknown as Sale
      ]
    })
    render(
      <MemoryRouter>
        <POS />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByText('pos.tabs.history'))

    expect(await screen.findByText('pos.history.printButton')).toBeTruthy()
    expect(screen.queryByText('pos.history.voidButton')).toBeNull()
    expect(screen.queryByTitle('pos.history.deleteButton')).toBeNull()
  })

  it('spins the reprinted sale and holds the others until it finishes', async () => {
    const sale = (id: string) =>
      ({
        id,
        saleNumber: `S-${id}`,
        createdAt: '2026-11-07T00:00:00.000Z',
        items: [],
        subtotal: 100,
        discountAmount: 0,
        totalAmount: 100,
        paymentMethod: 'cash',
        cashierName: 'Cashier'
      }) as unknown as Sale
    usePOSStore.setState({ sales: [sale('s1'), sale('s2')] })
    const job = pendingPrint()
    vi.mocked(silentPrintReceipt).mockReturnValue(job.promise)
    render(
      <MemoryRouter>
        <POS />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByText('pos.tabs.history'))

    const [first, second] = await screen.findAllByText('pos.history.printButton')
    fireEvent.click(first)

    await waitFor(() => expectSpinning(first))
    expect(button(second)).toBeDisabled()

    await act(async () => job.finish({ ok: true }))
    expectIdle(first)
    expectIdle(second)
  })

  it('shows the auto-print on the Sale Complete button, so it cannot print a second copy', async () => {
    usePOSStore.setState({
      cart: [
        {
          productId: 'p1',
          sku: 'GS-1',
          name: 'Rope',
          unit: 'pcs',
          quantity: 1,
          unitPrice: 100
        } as unknown as CartLine
      ]
    })
    const job = pendingPrint()
    vi.mocked(silentPrintReceipt).mockReturnValue(job.promise)
    render(
      <MemoryRouter>
        <POS />
      </MemoryRouter>
    )
    await act(async () => undefined)

    fireEvent.click(screen.getByText('pos.completeSale'))

    const printAgain = await screen.findByText('pos.modal.printReceipt')
    await waitFor(() => expectSpinning(printAgain))
    fireEvent.click(printAgain)
    expect(silentPrintReceipt).toHaveBeenCalledTimes(1)

    await act(async () => job.finish({ ok: true }))
    expectIdle(printAgain)
  })

  it('says the printer is off on an auto-print, keeping the sale', async () => {
    usePOSStore.setState({
      cart: [
        {
          productId: 'p1',
          sku: 'GS-1',
          name: 'Rope',
          unit: 'pcs',
          quantity: 1,
          unitPrice: 100
        } as unknown as CartLine
      ]
    })
    vi.mocked(silentPrintReceipt).mockResolvedValue({ ok: false, queueProblem: 'offline' })
    render(
      <MemoryRouter>
        <POS />
      </MemoryRouter>
    )
    await act(async () => undefined)

    fireEvent.click(screen.getByText('pos.completeSale'))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('receipts.toast.printerOffline'))
    expect(usePOSStore.getState().sales).toHaveLength(1)
  })

  it('says a reprint is held back by the queue', async () => {
    usePOSStore.setState({
      sales: [
        {
          id: 's1',
          saleNumber: 'S-1',
          createdAt: '2026-11-07T00:00:00.000Z',
          items: [],
          subtotal: 100,
          discountAmount: 0,
          totalAmount: 100,
          paymentMethod: 'cash',
          cashierName: 'Cashier'
        } as unknown as Sale
      ]
    })
    vi.mocked(silentPrintReceipt).mockResolvedValue({ ok: false, queueProblem: 'still_queued' })
    render(
      <MemoryRouter>
        <POS />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByText('pos.tabs.history'))

    fireEvent.click(await screen.findByText('pos.history.printButton'))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('receipts.toast.printStillQueued'))
  })
})

describe('Rentals receipt', () => {
  const booking = {
    id: 'b1',
    spaceName: 'Hall',
    renterName: 'Ana Reyes',
    bookingDate: '2026-11-07',
    totalAmount: 500,
    amountPaid: 500
  } as BookingRow

  function renderModal() {
    const onClose = vi.fn()
    const onPrinted = vi.fn()
    render(
      <PrintBookingReceiptModal
        booking={booking}
        defaultCashierName="Cashier"
        onClose={onClose}
        onPrinted={onPrinted}
        initialReceiptType="service_invoice"
      />
    )
    return { onClose, onPrinted }
  }

  it('spins on Record & Print and closes only when printing is done', async () => {
    const job = pendingPrint()
    vi.mocked(printReceipt).mockReturnValue(job.promise)
    const { onClose, onPrinted } = renderModal()

    const record = await screen.findByText('rentals.bookingReceipt.recordAndPrint')
    fireEvent.click(record)

    await waitFor(() => expect(button(record)).toBeDisabled())
    expect(button(record).querySelector('svg')).not.toBeNull()
    expect(screen.getByText('common.cancel').closest('button')).toBeDisabled()
    expect(onPrinted).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()

    await act(async () => job.finish({ ok: true }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('keeps the record and says so when the printer fails', async () => {
    vi.mocked(printReceipt).mockResolvedValue({ ok: false, error: 'offline' })
    const { onClose, onPrinted } = renderModal()

    fireEvent.click(await screen.findByText('rentals.bookingReceipt.recordAndPrint'))

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onPrinted).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith('receipts.toast.printFailed')
  })

  it('says the printer is off, and still keeps the record', async () => {
    vi.mocked(printReceipt).mockResolvedValue({ ok: false, queueProblem: 'offline' })
    const { onClose, onPrinted } = renderModal()

    fireEvent.click(await screen.findByText('rentals.bookingReceipt.recordAndPrint'))

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onPrinted).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith('receipts.toast.printerOffline')
  })
})

describe('queue messages', () => {
  it.each(['printerBusy', 'printerOffline', 'printStillQueued'] as const)(
    'exists in both languages: %s',
    (key) => {
      expect(en.receipts.toast[key]).toBeTruthy()
      expect(tl.receipts.toast[key]).toBeTruthy()
      expect(tl.receipts.toast[key]).not.toBe(en.receipts.toast[key])
    }
  )
})
