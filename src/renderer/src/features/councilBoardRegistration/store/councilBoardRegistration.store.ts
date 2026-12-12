import { create } from 'zustand'
import {
  persistDoc,
  deleteDocById,
  hydrateCollection,
  reportHydrateFailure
} from '@/shared/lib/firestoreSync'
import { appendAuditLog } from '@/app/store/auditLog.store'
import { useAppStore } from '@/app/store/app.store'
import type { CouncilBoardRegistration } from '../types/councilBoardRegistration.types'

const COLLECTION = 'councilBoardRegistrations'

function actorName() {
  return useAppStore.getState().currentUser?.fullName ?? 'System'
}

interface CouncilBoardRegistrationState {
  registrations: CouncilBoardRegistration[]
  hydrated: boolean
  hydrate: (force?: boolean) => Promise<void>
  addRegistration: (registration: CouncilBoardRegistration) => void
  updateRegistration: (id: string, patch: Partial<CouncilBoardRegistration>) => void
  deleteRegistration: (id: string) => void
}

// Same shape as features/districtCommittee's own registration store — one filing per school
// year, persisted whole on every change.
export const useCouncilBoardRegistrationStore = create<CouncilBoardRegistrationState>()(
  (set, get) => ({
    registrations: [],
    hydrated: false,

    hydrate: async (force = false) => {
      if (get().hydrated && !force) return
      try {
        const registrations = await hydrateCollection<CouncilBoardRegistration>(COLLECTION)
        set({ registrations, hydrated: true })
      } catch (err) {
        reportHydrateFailure('[councilBoardRegistration.store] Failed to hydrate', err)
      }
    },

    addRegistration: (registration) => {
      set((s) => ({ registrations: [registration, ...s.registrations] }))
      persistDoc(COLLECTION, registration.id, registration)
      appendAuditLog({
        action: 'council_board_registration_created',
        actorName: actorName(),
        entityType: 'council_board_registration',
        summary: `Council Board Registration filed (${registration.schoolYear}).`
      })
    },

    updateRegistration: (id, patch) => {
      set((s) => ({
        registrations: s.registrations.map((r) => (r.id === id ? { ...r, ...patch } : r))
      }))
      const registration = get().registrations.find((r) => r.id === id)
      if (registration) persistDoc(COLLECTION, id, registration)
      appendAuditLog({
        action: 'council_board_registration_updated',
        actorName: actorName(),
        entityType: 'council_board_registration',
        summary: `Council Board Registration (${registration?.schoolYear ?? id}) updated.`
      })
    },

    deleteRegistration: (id) => {
      const registration = get().registrations.find((r) => r.id === id)
      set((s) => ({ registrations: s.registrations.filter((r) => r.id !== id) }))
      deleteDocById(COLLECTION, id)
      appendAuditLog({
        action: 'council_board_registration_deleted',
        actorName: actorName(),
        entityType: 'council_board_registration',
        summary: `Council Board Registration (${registration?.schoolYear ?? id}) deleted.`
      })
    }
  })
)
