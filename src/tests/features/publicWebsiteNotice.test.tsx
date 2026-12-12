import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))

import {
  AnnouncementModal,
  emptyAnnouncementForm
} from '@/features/announcements/components/AnnouncementModal'
import {
  ActivityFormModal,
  emptyActivityForm
} from '@/features/activities/components/ActivityFormModal'
import en from '@/i18n/locales/en'

// Every announcement and activity also shows on the council's public website (gspis-website), so
// the posting forms say so — staff shouldn't post something internal without knowing that.
describe('public website notice on the posting forms', () => {
  it('the announcement form says posts are public', () => {
    render(
      <AnnouncementModal
        open
        onOpenChange={vi.fn()}
        form={emptyAnnouncementForm()}
        setForm={vi.fn()}
        onSave={vi.fn()}
        editing={false}
      />
    )
    expect(screen.getByText('announcements.form.publicNotice')).toBeTruthy()
  })

  it('the activity form says activities are public', () => {
    render(
      <ActivityFormModal
        open
        onOpenChange={vi.fn()}
        editTarget={null}
        form={emptyActivityForm()}
        setForm={vi.fn()}
        onSave={vi.fn()}
      />
    )
    expect(screen.getByText('activities.form.publicNotice')).toBeTruthy()
  })

  it('the notice reads the same in English', () => {
    const notice = "Everything posted here also appears on the council's public website."
    expect(en.announcements.form.publicNotice).toBe(notice)
    expect(en.activities.form.publicNotice).toBe(notice)
  })
})
