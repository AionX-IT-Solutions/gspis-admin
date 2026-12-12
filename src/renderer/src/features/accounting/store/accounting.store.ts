import { create } from 'zustand'
import {
  persistDoc,
  hydrateCollection,
  reportHydrateFailure,
  deleteDocById
} from '@/shared/lib/firestoreSync'
import type { Account, Vendor } from '../types/accounting.types'

interface AccountingState {
  vendors: Vendor[]
  accounts: Account[]
  hydrated: boolean
  hydrate: (force?: boolean) => Promise<void>
  addVendor: (vendor: Vendor) => void
  updateVendor: (id: string, patch: Partial<Vendor>) => void
  deleteVendor: (id: string) => void
}

/** gspis-app keeps vendors in its own shape (contact name, tags, notes, no balance or status),
 *  so one added there opens here with the Vendors table's own defaults instead of blanks. Its
 *  own fields stay on the record, so saving here doesn't erase them. */
function normalizeVendor(vendor: Vendor & { contactName?: string }): Vendor {
  return {
    ...vendor,
    company: vendor.company ?? vendor.contactName,
    email: vendor.email ?? '',
    phone: vendor.phone ?? '',
    category: vendor.category ?? '',
    balance: vendor.balance ?? 0,
    status: vendor.status ?? 'active',
    avatarColor: vendor.avatarColor ?? '#8B5CF6'
  }
}

export const useAccountingStore = create<AccountingState>()((set, get) => ({
  vendors: [],
  accounts: [],
  hydrated: false,

  hydrate: async (force = false) => {
    if (get().hydrated && !force) return
    try {
      const [vendors, accounts] = await Promise.all([
        hydrateCollection<Vendor>('vendors'),
        hydrateCollection<Account>('accounts')
      ])
      set({ vendors: vendors.map(normalizeVendor), accounts, hydrated: true })
    } catch (err) {
      reportHydrateFailure('[accounting.store] Failed to hydrate', err)
    }
  },

  addVendor: (vendor) => {
    set((s) => ({ vendors: [vendor, ...s.vendors] }))
    persistDoc('vendors', vendor.id, vendor)
  },
  updateVendor: (id, patch) => {
    set((s) => ({ vendors: s.vendors.map((v) => (v.id === id ? { ...v, ...patch } : v)) }))
    const vendor = get().vendors.find((v) => v.id === id)
    if (vendor) persistDoc('vendors', id, vendor)
  },
  deleteVendor: (id) => {
    set((s) => ({ vendors: s.vendors.filter((v) => v.id !== id) }))
    deleteDocById('vendors', id)
  }
}))
