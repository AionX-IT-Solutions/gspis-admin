import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn(),
  stripUndefined: <T>(d: T) => d
}))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
vi.mock('@/shared/lib/firebase', () => ({ auth: {}, db: {} }))

import { persistDoc } from '@/shared/lib/firestoreSync'
import { appendAuditLog } from '@/app/store/auditLog.store'
import { useProgramReportsStore } from '@/features/programReports/store/programReports.store'
import {
  applyBadgeworkReport,
  badgeworkReportLabel,
  codesWithExistingNumbers,
  codesWithNewDistrict,
  type BadgeworkReport
} from '@/features/programReports/lib/badgeworkReport'
import { mergeBadgeworkSubmission } from '@/features/programReports/lib/mergeBadgeworkSubmission'
import type { ProgramReportLineItem } from '@/features/programReports/types/programReports.types'
import type {
  BadgeworkTable,
  LeaderBadgeworkSubmission
} from '@/features/troopLeaderSubmissions/types/badgeworkSubmission.types'

// gspis-website files a district's monthly Badgework numbers; approving one copies them into the
// matching Program Reports items for that district and month — and refuses, changing nothing,
// when the items no longer match the website's form.

const KEY = '2026-2027|4'
const EIGHT_POINT = [
  'spiritualityWellBeing',
  'preparedness',
  'familyLife',
  'heritageCitizenship',
  'arts',
  'environment',
  'worldCommunity',
  'economicSelfSufficiency'
]

const summary = (
  code: string,
  extra: Partial<ProgramReportLineItem> = {}
): ProgramReportLineItem => ({
  id: `id-${code}`,
  section: 'badgework',
  code,
  label: code,
  shape: 'ageLevelBreakdown',
  scope: 'district',
  tracksGoalMetrics: true,
  districtMonthlyBreakdowns: {},
  districtMonthlyPopulation: {},
  ...extra
})

const detail = (
  code: string,
  categories: string[],
  extra: Partial<ProgramReportLineItem> = {}
): ProgramReportLineItem => ({
  id: `id-${code}`,
  section: 'badgework',
  code,
  label: code,
  shape: 'categoryAgeLevelBreakdown',
  scope: 'district',
  tracksGoalMetrics: true,
  categories: categories.map((key) => ({ key, label: key })),
  districtMonthlyCategoryBreakdowns: {},
  districtMonthlyPopulation: {},
  ...extra
})

const seeded = (): ProgramReportLineItem[] => [
  summary('1.b.1'),
  detail('1.1', EIGHT_POINT),
  summary('1.b.2'),
  detail('1.b.2.1', ['yunga', 'wtd', 'idg', 'stv', 'surfSmart']),
  summary('1.b.3'),
  detail('1.b.3.1', ['value']),
  summary('1.b.4'),
  detail('1.b.4.1', ['value'])
]

const report = (tables: Partial<Record<string, BadgeworkTable>>): BadgeworkReport => ({
  district: 'Vigan I',
  programYear: '2026-2027',
  monthIndex: 4,
  tables: tables as BadgeworkReport['tables']
})

const byCode = (items: ProgramReportLineItem[], code: string) => {
  const item = items.find((i) => i.code === code)
  if (!item) throw new Error(`no ${code}`)
  return item
}

const withItem = (code: string, item: ProgramReportLineItem) =>
  seeded().map((i) => (i.code === code ? item : i))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('applyBadgeworkReport', () => {
  it('replace writes each filled part at the district and month', () => {
    const changed = applyBadgeworkReport(
      seeded(),
      report({
        '1.b.1': { earned: { junior: 5 }, awardedAgainstGoal: 2 },
        '1.1': { population: { junior: 20 }, categories: { arts: { junior: 3 } } }
      }),
      'replace'
    )
    expect(changed.map((i) => i.code)).toEqual(['1.b.1', '1.1'])
    const summaryItem = byCode(changed, '1.b.1')
    expect(summaryItem.districtMonthlyBreakdowns?.['Vigan I']?.[KEY]).toEqual({ junior: 5 })
    expect(summaryItem.districtMonthlyAwardedAgainstGoal?.['Vigan I']?.[KEY]).toBe(2)
    const detailItem = byCode(changed, '1.1')
    expect(detailItem.districtMonthlyPopulation?.['Vigan I']?.[KEY]).toEqual({ junior: 20 })
    expect(detailItem.districtMonthlyCategoryBreakdowns?.['Vigan I']?.[KEY]).toEqual({
      arts: { junior: 3 }
    })
  })

  it('replace overwrites that month only', () => {
    const items = withItem(
      '1.b.1',
      summary('1.b.1', {
        districtMonthlyBreakdowns: {
          'Vigan I': { [KEY]: { junior: 9, star: 4 }, '2026-2027|3': { junior: 1 } },
          Bantay: { [KEY]: { junior: 7 } }
        }
      })
    )
    const [item] = applyBadgeworkReport(
      items,
      report({ '1.b.1': { earned: { junior: 5 } } }),
      'replace'
    )
    expect(item?.districtMonthlyBreakdowns).toEqual({
      'Vigan I': { [KEY]: { junior: 5 }, '2026-2027|3': { junior: 1 } },
      Bantay: { [KEY]: { junior: 7 } }
    })
  })

  it('add sums key by key', () => {
    const items = seeded().map((i) => {
      if (i.code === '1.b.1') {
        return summary('1.b.1', {
          districtMonthlyBreakdowns: { 'Vigan I': { [KEY]: { junior: 9, star: 4 } } },
          districtMonthlyAwardedAgainstGoal: { 'Vigan I': { [KEY]: 3 } }
        })
      }
      if (i.code === '1.1') {
        return detail('1.1', EIGHT_POINT, {
          districtMonthlyCategoryBreakdowns: {
            'Vigan I': { [KEY]: { arts: { junior: 1 }, preparedness: { star: 2 } } }
          }
        })
      }
      return i
    })
    const changed = applyBadgeworkReport(
      items,
      report({
        '1.b.1': { earned: { junior: 5 }, awardedAgainstGoal: 2 },
        '1.1': { categories: { arts: { junior: 3, star: 1 } } }
      }),
      'add'
    )
    expect(byCode(changed, '1.b.1').districtMonthlyBreakdowns?.['Vigan I']?.[KEY]).toEqual({
      junior: 14,
      star: 4
    })
    expect(byCode(changed, '1.b.1').districtMonthlyAwardedAgainstGoal?.['Vigan I']?.[KEY]).toBe(5)
    expect(byCode(changed, '1.1').districtMonthlyCategoryBreakdowns?.['Vigan I']?.[KEY]).toEqual({
      arts: { junior: 4, star: 1 },
      preparedness: { star: 2 }
    })
  })

  it('leaves parts and tables the report did not fill alone', () => {
    const items = seeded().map((i) => {
      if (i.code === '1.1') {
        return detail('1.1', EIGHT_POINT, {
          districtMonthlyPopulation: { 'Vigan I': { [KEY]: { junior: 40 } } }
        })
      }
      if (i.code === '1.b.2') {
        return summary('1.b.2', {
          districtMonthlyBreakdowns: { 'Vigan I': { [KEY]: { star: 6 } } }
        })
      }
      return i
    })
    const changed = applyBadgeworkReport(
      items,
      report({
        '1.1': { categories: { arts: { junior: 3 } } },
        '1.b.2': { awardedAgainstGoal: 1 }
      }),
      'replace'
    )
    expect(changed.map((i) => i.code)).toEqual(['1.1', '1.b.2'])
    expect(byCode(changed, '1.1').districtMonthlyPopulation?.['Vigan I']?.[KEY]).toEqual({
      junior: 40
    })
    expect(byCode(changed, '1.b.2').districtMonthlyBreakdowns?.['Vigan I']?.[KEY]).toEqual({
      star: 6
    })
    expect(byCode(changed, '1.b.2').districtMonthlyAwardedAgainstGoal?.['Vigan I']?.[KEY]).toBe(1)
  })

  it('refuses a missing code, a duplicate code, a changed shape and an unknown key, changing nothing', () => {
    const cases: [ProgramReportLineItem[], BadgeworkReport, string][] = [
      [
        seeded().filter((i) => i.code !== '1.b.2'),
        report({ '1.b.1': { earned: { junior: 1 } }, '1.b.2': { earned: { junior: 1 } } }),
        'Program Reports has no Badgework item 1.b.2 — it may have been renamed. Fix the code there, then approve again.'
      ],
      [
        [...seeded(), summary('1.b.1', { id: 'duplicate' })],
        report({ '1.b.1': { earned: { junior: 1 } } }),
        'Program Reports has more than one Badgework item coded 1.b.1. Remove the duplicate there, then approve again.'
      ],
      [
        withItem('1.b.3', summary('1.b.3', { shape: 'count' })),
        report({ '1.b.3': { earned: { star: 1 } } }),
        "Program Reports' Badgework item 1.b.3 is no longer set up the way the website's form expects. Check the item there, then approve again."
      ],
      [
        seeded(),
        report({ '1.b.2.1': { categories: { yunga2: { junior: 1 } } } }),
        `Program Reports' 1.b.2.1 no longer has the "yunga2" column this report uses. The website's Badgework form needs the same change before this report can be approved.`
      ],
      [
        withItem(
          '1.b.4',
          summary('1.b.4', {
            ageLevels: [
              { key: 'twinkler', label: 'Twinkler' },
              { key: 'star', label: 'Star' },
              { key: 'junior', label: 'Junior' },
              { key: 'senior', label: 'Senior' }
            ]
          })
        ),
        report({ '1.b.4': { earned: { cadet: 2 } } }),
        `Program Reports' 1.b.4 no longer has the "cadet" column this report uses. The website's Badgework form needs the same change before this report can be approved.`
      ]
    ]
    for (const [items, badReport, message] of cases) {
      const before = JSON.parse(JSON.stringify(items))
      expect(() => applyBadgeworkReport(items, badReport, 'replace')).toThrow(message)
      expect(items).toEqual(before)
    }
  })
})

describe('codesWithExistingNumbers', () => {
  it('spots numbers already recorded for that district and month', () => {
    const recorded = (counts: Record<string, Record<string, number>>) =>
      withItem('1.b.1', summary('1.b.1', { districtMonthlyBreakdowns: { 'Vigan I': counts } }))
    const r = report({
      '1.b.1': { earned: { junior: 1 } },
      '1.1': { categories: { arts: { junior: 1 } } }
    })
    expect(codesWithExistingNumbers(recorded({ [KEY]: { junior: 9 } }), r)).toEqual(['1.b.1'])
    expect(codesWithExistingNumbers(recorded({ [KEY]: { junior: 0 } }), r)).toEqual([])
    expect(codesWithExistingNumbers(recorded({ '2026-2027|3': { junior: 9 } }), r)).toEqual([])
    // A part the report doesn't write doesn't count.
    expect(
      codesWithExistingNumbers(
        recorded({ [KEY]: { junior: 9 } }),
        report({ '1.b.1': { awardedAgainstGoal: 1 } })
      )
    ).toEqual([])
  })
})

describe('codesWithNewDistrict', () => {
  it('flags a district the item does not have exactly', () => {
    const r = report({ '1.b.1': { earned: { junior: 1 } } })
    const spelledDifferently = withItem(
      '1.b.1',
      summary('1.b.1', { districtMonthlyBreakdowns: { 'vigan i': { [KEY]: { junior: 1 } } } })
    )
    expect(codesWithNewDistrict(spelledDifferently, r)).toEqual(['1.b.1'])
    const known = withItem(
      '1.b.1',
      summary('1.b.1', {
        districtMonthlyBreakdowns: { 'Vigan I': { '2025-2026|0': { junior: 1 } } }
      })
    )
    expect(codesWithNewDistrict(known, r)).toEqual([])
  })
})

describe('badgeworkReportLabel', () => {
  it('names the district and month', () => {
    expect(
      badgeworkReportLabel({ district: 'Vigan I', programYear: '2026-2027', monthIndex: 4 })
    ).toBe('Vigan I — November 2026')
    expect(
      badgeworkReportLabel({ district: 'Santa', programYear: '2026-2027', monthIndex: 6 })
    ).toBe('Santa — January 2027')
  })
})

describe('mergeBadgeworkSubmission', () => {
  const submission = (
    tables: Partial<Record<string, BadgeworkTable>>
  ): LeaderBadgeworkSubmission => ({
    id: 'sub-1',
    submittedByUid: 'uid-1',
    submittedByEmail: 'leah@example.com',
    submittedByName: 'Leah Account',
    status: 'pending',
    createdAt: '2026-11-20T08:00:00.000Z',
    updatedAt: '2026-11-20T08:00:00.000Z',
    source: 'website',
    coverage: 'troop',
    coverageName: 'Troop 12',
    ...report(tables)
  })

  it('merges through the store and saves each changed item once', () => {
    const items = withItem(
      '1.b.1',
      summary('1.b.1', {
        districtMonthlyBreakdowns: { 'Vigan I': { [KEY]: { junior: 9, star: 4 } } }
      })
    )
    useProgramReportsStore.setState({ lineItems: items, hydrated: true })

    mergeBadgeworkSubmission(
      submission({
        '1.b.1': { earned: { junior: 5 } },
        '1.1': { categories: { arts: { junior: 3 } } }
      }),
      'add'
    )

    expect(vi.mocked(persistDoc)).toHaveBeenCalledTimes(2)
    expect(vi.mocked(persistDoc).mock.calls.map((c) => [c[0], c[1]])).toEqual([
      ['programReportLineItems', 'id-1.b.1'],
      ['programReportLineItems', 'id-1.1']
    ])
    const stored = useProgramReportsStore.getState().lineItems
    expect(byCode(stored, '1.b.1').districtMonthlyBreakdowns?.['Vigan I']?.[KEY]).toEqual({
      junior: 14,
      star: 4
    })
    expect(stored).toHaveLength(8)
    expect(vi.mocked(appendAuditLog)).toHaveBeenCalledTimes(1)
  })

  it('replaces when no choice is passed', () => {
    const items = withItem(
      '1.b.1',
      summary('1.b.1', { districtMonthlyBreakdowns: { 'Vigan I': { [KEY]: { junior: 9 } } } })
    )
    useProgramReportsStore.setState({ lineItems: items, hydrated: true })
    mergeBadgeworkSubmission(submission({ '1.b.1': { earned: { junior: 5 } } }))
    expect(
      byCode(useProgramReportsStore.getState().lineItems, '1.b.1').districtMonthlyBreakdowns?.[
        'Vigan I'
      ]?.[KEY]
    ).toEqual({ junior: 5 })
  })

  it('refuses while Program Reports is still loading', () => {
    useProgramReportsStore.setState({ lineItems: [], hydrated: false })
    expect(() =>
      mergeBadgeworkSubmission(submission({ '1.b.1': { earned: { junior: 5 } } }))
    ).toThrow('Program Reports is still loading — try again in a moment.')
    expect(vi.mocked(persistDoc)).not.toHaveBeenCalled()
  })
})
