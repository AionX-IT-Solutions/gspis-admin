import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useProgramReportsStore } from '../store/programReports.store'
import { codesWithExistingNumbers, codesWithNewDistrict } from '../lib/badgeworkReport'
import { DEFAULT_AGE_LEVELS } from '../types/programReports.types'
import {
  BADGEWORK_CODES,
  BADGEWORK_SUMMARY_CODES,
  type BadgeworkCode,
  type BadgeworkTable,
  type LeaderBadgeworkSubmission
} from '@/features/troopLeaderSubmissions/types/badgeworkSubmission.types'

// REPORTS.xls wording — kept in English in every language, like the printed form.
const AGAINST_GOAL = 'Total No. of Badges Awarded Against Goal'
const AWARDED_LABEL: Partial<Record<BadgeworkCode, string>> = {
  '1.b.3.1': 'Total No. of Badges Awarded',
  '1.b.4.1': 'Total No. of Badges Awarded'
}

const cellStyle: CSSProperties = {
  border: '1px solid var(--c-border)',
  padding: '4px 8px',
  fontSize: 12,
  textAlign: 'center',
  whiteSpace: 'nowrap'
}
const headStyle: CSSProperties = { ...cellStyle, fontWeight: 600, color: 'var(--c-text-3)' }

const sum = (counts: Record<string, number> | undefined) =>
  Object.values(counts ?? {}).reduce((total, value) => total + (value ?? 0), 0)

/** A Badgework report's tables, read-only, on the Membership Submissions review screen — each
 *  with whether Program Reports already holds numbers for that district and month, and a note
 *  when the district would be a new row there. */
export function BadgeworkReportDetail({ submission }: { submission: LeaderBadgeworkSubmission }) {
  const { t } = useTranslation()
  const lineItems = useProgramReportsStore((s) => s.lineItems)
  const existing = new Set(codesWithExistingNumbers(lineItems, submission))
  const newDistrict = new Set(codesWithNewDistrict(lineItems, submission))

  const tables = BADGEWORK_CODES.flatMap((code) => {
    const table: BadgeworkTable | undefined = submission.tables?.[code]
    return table ? [{ code, table }] : []
  })

  return (
    <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 18 }}>
      {tables.map(({ code, table }) => {
        const item = lineItems.find((i) => i.section === 'badgework' && i.code === code)
        const summary = BADGEWORK_SUMMARY_CODES.has(code)
        const levels = item?.ageLevels?.length ? item.ageLevels : DEFAULT_AGE_LEVELS
        const itemCategories = item?.categories ?? []
        const extraKeys = Object.keys(table.categories ?? {}).filter(
          (key) => !itemCategories.some((c) => c.key === key)
        )
        const categories = summary
          ? []
          : [...itemCategories, ...extraKeys.map((key) => ({ key, label: key }))]
        const total = summary
          ? sum(table.earned)
          : Object.values(table.categories ?? {}).reduce((acc, counts) => acc + sum(counts), 0)

        return (
          <div key={code}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
              {`${code} ${item?.label ?? ''}`.trim()}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ ...headStyle, textAlign: 'left' }}>Age Level</th>
                    {summary ? (
                      <th style={headStyle}>No. of Girls Earned Badges</th>
                    ) : (
                      <>
                        <th style={headStyle}>Total No. of Girls</th>
                        {categories.map((c) => (
                          <th key={c.key} style={headStyle}>
                            {c.label}
                          </th>
                        ))}
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {levels.map((level) => (
                    <tr key={level.key}>
                      <td style={{ ...cellStyle, textAlign: 'left' }}>{level.label}</td>
                      {summary ? (
                        <td style={cellStyle}>{table.earned?.[level.key] ?? ''}</td>
                      ) : (
                        <>
                          <td style={cellStyle}>{table.population?.[level.key] ?? ''}</td>
                          {categories.map((c) => (
                            <td key={c.key} style={cellStyle}>
                              {table.categories?.[c.key]?.[level.key] ?? ''}
                            </td>
                          ))}
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ fontSize: 12, marginTop: 6 }}>
              Total No. of Girls Earned Badges: {total} · {AWARDED_LABEL[code] ?? AGAINST_GOAL}:{' '}
              {table.awardedAgainstGoal ?? '—'}
            </div>
            <div style={{ fontSize: 12, marginTop: 4, color: 'var(--c-text-3)' }}>
              {existing.has(code)
                ? t('badgeworkReports.recorded')
                : t('badgeworkReports.nothingRecorded')}
            </div>
            {newDistrict.has(code) && (
              <div style={{ fontSize: 12, marginTop: 2, color: '#d97706' }}>
                {t('badgeworkReports.newDistrict', {
                  district: submission.district,
                  code
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
