import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import { emptyProductForm, ProductFormModal } from '@/features/pos/components/ProductFormModal'
import { useProducts } from '@/features/pos/hooks/useProducts'
import { usePOSStore } from '@/features/pos/store/pos.store'
import type { Product } from '@/features/pos/types/pos.types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn()
}))

vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('@/shared/hooks/useSkeletonLoading', () => ({ useSkeletonLoading: () => false }))
vi.mock('@/app/hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() })
}))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))

// A product gspis-app created, with a category only that app knows about.
const fromMobile: Product = {
  id: 'p1',
  sku: 'GS-1',
  barcode: 'GS-1',
  name: 'Rope',
  description: '',
  categoryId: 'cat-uniforms',
  color: '#123456',
  costPrice: 50,
  sellingPrice: 110,
  stockQuantity: 5,
  reorderLevel: 2,
  unit: 'pcs',
  isActive: true,
  createdAt: '2026-11-06T00:00:00.000Z',
  updatedAt: '2026-11-06T00:00:00.000Z'
}

beforeEach(() => {
  usePOSStore.setState({ products: [], sales: [], purchases: [] })
})

describe('product form', () => {
  it('has no category field, leaving Unit as its only dropdown', () => {
    render(
      <ProductFormModal
        open
        onOpenChange={() => {}}
        editTarget={null}
        form={emptyProductForm()}
        setForm={() => {}}
        onSave={() => {}}
      />
    )
    expect(screen.getByText('products.form.skuBarcode')).toBeTruthy()
    expect(screen.queryByText('products.form.category')).toBeNull()
    expect(screen.getAllByRole('combobox')).toHaveLength(1)
  })
})

describe('saving a product', () => {
  function save(change: (hook: ReturnType<typeof useProducts>) => void) {
    const { result } = renderHook(() => useProducts())
    act(() => change(result.current))
    act(() => result.current.handleSaveProduct())
    return usePOSStore.getState().products
  }

  it('leaves a category gspis-app set when the product is edited here', () => {
    usePOSStore.setState({ products: [fromMobile] })
    const [saved] = save((hook) => {
      hook.openEdit(fromMobile)
      hook.setForm((f) => ({ ...f, name: 'Rope (long)' }))
    })
    expect(saved.name).toBe('Rope (long)')
    expect(saved.categoryId).toBe('cat-uniforms')
    expect(saved.color).toBe('#123456')
  })

  it('still writes the fields gspis-app reads on a product added here', () => {
    const [saved] = save((hook) => {
      hook.openAdd()
      hook.setForm((f) => ({ ...f, sku: 'GS-2', name: 'Cap' }))
    })
    expect(saved.categoryId).toBe('')
    expect(saved.color).toBe('#8B5CF6')
  })
})
