import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/shared/components/ui/Modal'
import { Button } from '@/shared/components/ui/Button'
import type { BadgeworkMergeMode } from '../lib/badgeworkReport'

interface BadgeworkModeModalProps {
  open: boolean
  /** "Vigan I — November 2026". */
  report: string
  /** The tables that already have numbers for that district and month. */
  codes: string[]
  /** Pre-selected from the report's "covers": one troop or school → add, whole district → replace. */
  suggested: BadgeworkMergeMode
  onConfirm: (mode: BadgeworkMergeMode) => void
  onCancel: () => void
}

/** Shown before approving a Badgework report when Program Reports already has numbers for that
 *  district and month: add the report's numbers to them, or replace them. */
export function BadgeworkModeModal({
  open,
  report,
  codes,
  suggested,
  onConfirm,
  onCancel
}: BadgeworkModeModalProps) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<BadgeworkMergeMode>(suggested)

  // Start from the suggestion again each time the modal opens (or the suggestion changes).
  const [shownFor, setShownFor] = useState({ open, suggested })
  if (shownFor.open !== open || shownFor.suggested !== suggested) {
    setShownFor({ open, suggested })
    setMode(suggested)
  }

  const options: { value: BadgeworkMergeMode; label: string; hint: string }[] = [
    {
      value: 'add',
      label: t('badgeworkReports.add'),
      hint: t('badgeworkReports.addHint')
    },
    {
      value: 'replace',
      label: t('badgeworkReports.replace'),
      hint: t('badgeworkReports.replaceHint')
    }
  ]

  return (
    <Modal
      open={open}
      onOpenChange={(next) => !next && onCancel()}
      title={t('badgeworkReports.modeTitle')}
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" size="sm" onClick={() => onConfirm(mode)}>
            {t('badgeworkReports.continue')}
          </Button>
        </>
      }
    >
      <p style={{ fontSize: 13, marginBottom: 12 }}>
        {t('badgeworkReports.modeMessage', { report, codes: codes.join(', ') })}
      </p>
      <div role="radiogroup" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {options.map((option) => (
          <label
            key={option.value}
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
              padding: 10,
              borderRadius: 8,
              cursor: 'pointer',
              border: `1px solid ${mode === option.value ? 'var(--c-accent)' : 'var(--c-border)'}`
            }}
          >
            <input
              type="radio"
              name="badgework-merge-mode"
              value={option.value}
              checked={mode === option.value}
              onChange={() => setMode(option.value)}
              style={{ marginTop: 3 }}
            />
            <span>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>
                {option.label}
              </span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--c-text-3)' }}>
                {option.hint}
              </span>
            </span>
          </label>
        ))}
      </div>
    </Modal>
  )
}
