import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import { hydrateCollection, persistDoc } from '@/shared/lib/firestoreSync'
import { deleteFile, uploadFile } from '@/shared/lib/storageSync'
import { usePOSStore } from '@/features/pos/store/pos.store'
import { mobileOrderToSale, type MobileOrder } from '@/features/pos/lib/mobileSale'
import type { Product } from '@/features/pos/types/pos.types'
import { useAccountingStore } from '@/features/accounting/store/accounting.store'
import { useBankBalances } from '@/features/scrd/hooks/useBankBalances'
import { useBanksStore } from '@/features/scrd/store/banks.store'
import { LogEntriesModal } from '@/features/programReports/components/LogEntriesModal'
import { useProgramReportsStore } from '@/features/programReports/store/programReports.store'
import { useProfile } from '@/features/profile/hooks/useProfile'
import { useAppStore } from '@/app/store/app.store'

const { t } = vi.hoisted(() => ({ t: (key: string) => key }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t, i18n: { language: 'en' } })
}))
vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn()
}))
vi.mock('@/shared/lib/storageSync', () => ({
  uploadFile: vi.fn(),
  deleteFile: vi.fn(),
  downloadFile: vi.fn()
}))
vi.mock('@/features/users/lib/staffUserFunctions', () => ({
  setStaffUserPhoto: vi.fn(() => Promise.resolve())
}))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('@/app/hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() })
}))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))

const product = {
  id: 'p1',
  sku: 'NES-001',
  unit: 'pcs',
  name: 'Scout Scarf',
  imageUrl: ''
} as unknown as Product

const mobileOrder: MobileOrder = {
  id: 'o1',
  orderNumber: 'ORD-0001',
  items: [{ id: 'i1', productId: 'p1', name: 'Scout Scarf', price: 110, quantity: 2 }],
  subtotal: 220,
  discount: 20,
  total: 200,
  paymentMethod: 'cash',
  status: 'completed',
  cashierName: 'Cashier',
  createdAt: '2026-11-06T02:00:00.000Z',
  updatedAt: '2026-11-06T02:00:00.000Z'
}

const adminSale = {
  id: 's1',
  saleNumber: '00012',
  cashierName: 'Tristan',
  items: [],
  discountAmount: 0,
  subtotal: 100,
  totalAmount: 100,
  paymentMethod: 'cash',
  createdAt: '2026-11-06T01:00:00.000Z'
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('a sale rung up on the phone', () => {
  it('reads as an admin sale, so every report counts it', () => {
    expect(mobileOrderToSale(mobileOrder, [product])).toMatchObject({
      id: 'o1',
      saleNumber: 'ORD-0001',
      subtotal: 220,
      discountAmount: 20,
      totalAmount: 200,
      voided: false,
      fromMobile: true,
      items: [{ productId: 'p1', sku: 'NES-001', unit: 'pcs', unitPrice: 110, subtotal: 220 }]
    })
  })

  it('counts only what was kept after a partial refund, as the phone does', () => {
    const refunded = { ...mobileOrder, status: 'partially_refunded' as const, refundedAmount: 55 }
    expect(mobileOrderToSale(refunded, []).totalAmount).toBe(145)
  })

  it('reads a voided order as voided', () => {
    const voided = { ...mobileOrder, status: 'voided' as const, statusReason: 'Mistake' }
    expect(mobileOrderToSale(voided, [])).toMatchObject({ voided: true, voidReason: 'Mistake' })
  })

  it("files the phone's wallet payments under admin's e-wallet", () => {
    expect(mobileOrderToSale({ ...mobileOrder, paymentMethod: 'wallet' }, []).paymentMethod).toBe(
      'e-wallet'
    )
  })
})

describe('loading the POS', () => {
  function collections(byName: Record<string, unknown[] | Error>) {
    vi.mocked(hydrateCollection).mockImplementation(async (name: string) => {
      const found = byName[name]
      if (found instanceof Error) throw found
      return (found ?? []) as never
    })
  }

  it('reads both apps sales into one list', async () => {
    collections({ products: [product], sales: [adminSale, mobileOrder] })
    await usePOSStore.getState().hydrate(true)

    const sales = usePOSStore.getState().sales
    expect(sales.map((s) => s.saleNumber)).toEqual(['00012', 'ORD-0001'])
    expect(sales[1].totalAmount).toBe(200)
  })

  it("still loads for a role that can't read purchase orders", async () => {
    collections({ products: [product], purchaseOrders: new Error('permission-denied') })
    await usePOSStore.getState().hydrate(true)

    expect(usePOSStore.getState().hydrated).toBe(true)
    expect(usePOSStore.getState().products).toHaveLength(1)
  })

  it('keeps only received purchase orders, the ones money left for', async () => {
    collections({
      purchaseOrders: [
        { id: 'po1', status: 'received', total: 300, receivedAt: '2026-11-05T00:00:00.000Z' },
        { id: 'po2', status: 'pending', total: 999 }
      ]
    })
    await usePOSStore.getState().hydrate(true)

    expect(usePOSStore.getState().receivedPurchaseOrders.map((po) => po.id)).toEqual(['po1'])
  })
})

describe('changing a phone sale from the admin', () => {
  beforeEach(() => {
    usePOSStore.setState({
      products: [product],
      sales: [mobileOrderToSale(mobileOrder, [product])]
    })
  })

  it('does not void it, which would rewrite the phone record in admin shape', () => {
    usePOSStore.getState().voidSale('o1', 'Admin', 'Mistake')
    expect(usePOSStore.getState().sales[0].voided).toBe(false)
    expect(persistDoc).not.toHaveBeenCalled()
  })

  it('does not delete it', () => {
    usePOSStore.getState().deleteSale('o1', 'Admin')
    expect(usePOSStore.getState().sales).toHaveLength(1)
  })
})

describe('SCRD money out', () => {
  it('takes received purchase orders out of Cash on Hand, as the phone does', () => {
    useBanksStore.setState({
      banks: [
        {
          id: 'b1',
          name: 'Cash on Hand',
          openingBalance: 1000,
          currentBalance: 1000,
          isActive: true,
          createdAt: '',
          updatedAt: ''
        }
      ] as never
    })
    usePOSStore.setState({
      purchases: [{ id: 'r1', productId: 'p1', quantity: 1, unitCost: 50, amount: 50, date: '' }],
      receivedPurchaseOrders: [{ id: 'po1', status: 'received', total: 300 }]
    })

    const { result } = renderHook(() => useBankBalances())

    const cash = result.current.bankAccountBalances.find((b) => b.account === 'Cash on Hand')
    expect(cash?.disbursements).toBe(350)
  })
})

describe('a vendor added on the phone', () => {
  it('opens with every field the Vendors table shows', async () => {
    vi.mocked(hydrateCollection).mockImplementation(async (name: string) =>
      name === 'vendors'
        ? ([{ id: 'v1', name: 'Acme', contactName: 'Ana', tags: [], createdAt: '' }] as never)
        : []
    )
    await useAccountingStore.getState().hydrate(true)

    expect(useAccountingStore.getState().vendors[0]).toMatchObject({
      company: 'Ana',
      email: '',
      phone: '',
      balance: 0,
      status: 'active',
      tags: []
    })
    expect(useAccountingStore.getState().vendors[0].avatarColor).toBeTruthy()
  })
})

describe('a log entry made on the phone', () => {
  it('shows under the default columns instead of crashing the Log Entries window', () => {
    useProgramReportsStore.setState({
      lineItems: [
        {
          id: 'li1',
          section: 'badgework',
          code: '1.a',
          label: 'Activities',
          shape: 'log',
          scope: 'council',
          entries: [{ id: 'e1', date: '2026-11-06', description: 'Camp', quantity: 3 }]
        }
      ] as never
    })

    render(<LogEntriesModal lineItemId="li1" onClose={() => undefined} />)

    expect(screen.getByText('Camp')).toBeTruthy()
  })
})

describe('product photos', () => {
  const stored = 'https://firebasestorage.googleapis.com/v0/b/x/o/productImages%2F1.jpg?alt=media'

  beforeEach(() => {
    usePOSStore.setState({ products: [{ ...product, imageUrl: stored }] })
  })

  it('removes the old file when the photo is replaced', () => {
    usePOSStore.getState().updateProduct('p1', { imageUrl: 'data:image/png;base64,AAAA' })
    expect(deleteFile).toHaveBeenCalledWith(stored)
  })

  it('removes the file with the product', () => {
    usePOSStore.getState().deleteProduct('p1')
    expect(deleteFile).toHaveBeenCalledWith(stored)
  })

  it('keeps a file another product still shows', () => {
    usePOSStore.setState({
      products: [
        { ...product, imageUrl: stored },
        { ...product, id: 'p2', imageUrl: stored }
      ]
    })
    usePOSStore.getState().deleteProduct('p1')
    expect(deleteFile).not.toHaveBeenCalled()
  })

  it('has nothing to remove for an image kept inline', () => {
    usePOSStore.setState({ products: [{ ...product, imageUrl: 'data:image/png;base64,AAAA' }] })
    usePOSStore.getState().deleteProduct('p1')
    expect(deleteFile).not.toHaveBeenCalled()
  })
})

describe('changing your profile photo', () => {
  it('removes a photo set from the phone, which saves no path', async () => {
    const phonePhoto =
      'https://firebasestorage.googleapis.com/v0/b/x/o/userPhotos%2Fu1%2F1.jpg?alt=media'
    useAppStore.setState({
      currentUser: { id: 'u1', fullName: 'Ana', role: 'admin', email: '', photoUrl: phonePhoto }
    } as never)
    vi.mocked(uploadFile).mockResolvedValue('https://firebasestorage.googleapis.com/new.jpg')

    const { result } = renderHook(() => useProfile())
    await act(() => result.current.handlePhotoChange(new File(['x'], 'me.jpg')))

    expect(deleteFile).toHaveBeenCalledWith(phonePhoto)
  })
})
