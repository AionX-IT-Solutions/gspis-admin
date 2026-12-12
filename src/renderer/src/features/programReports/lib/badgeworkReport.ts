import {
  BADGEWORK_CODES,
  BADGEWORK_SUMMARY_CODES,
  type BadgeworkCode,
  type BadgeworkTable,
  type LeaderBadgeworkSubmission
} from '@/features/troopLeaderSubmissions/types/badgeworkSubmission.types'
import {
  DEFAULT_AGE_LEVELS,
  DEFAULT_CATEGORY_BREAKDOWN_CATEGORIES,
  districtsFor,
  monthKey,
  type AgeLevelCounts,
  type CategoryAgeLevelCounts,
  type ProgramReportLineItem
} from '../types/programReports.types'

// Approving a member's Badgework report (filed on gspis-website) copies its numbers into the
// matching Program Reports items for that district and month. Pure functions — the store-facing
// merge is mergeBadgeworkSubmission.ts.

export type BadgeworkMergeMode = 'add' | 'replace'

export type BadgeworkReport = Pick<
  LeaderBadgeworkSubmission,
  'district' | 'programYear' | 'monthIndex' | 'tables'
>

/** By monthIndex (0 = July). */
const MONTHS = [
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'January',
  'February',
  'March',
  'April',
  'May',
  'June'
]

/** "November 2026" for programYear '2026-2027', monthIndex 4. */
export function badgeworkMonthLabel(programYear: string, monthIndex: number): string {
  const startYear = Number(programYear.slice(0, 4))
  const year = monthIndex <= 5 ? startYear : startYear + 1
  return `${MONTHS[monthIndex] ?? ''} ${year}`
}

/** "Vigan I — November 2026". */
export function badgeworkReportLabel(
  r: Pick<BadgeworkReport, 'district' | 'programYear' | 'monthIndex'>
): string {
  return `${r.district} — ${badgeworkMonthLabel(r.programYear, r.monthIndex)}`
}

interface TableMatch {
  code: BadgeworkCode
  table: BadgeworkTable
  item: ProgramReportLineItem
}

function matchingItems(items: ProgramReportLineItem[], code: BadgeworkCode) {
  return items.filter((i) => i.section === 'badgework' && i.code === code)
}

/** The report's tables in page order, each with its one matching item. Every table is checked
 *  before anything is written, so a refusal changes nothing. */
function matchTables(items: ProgramReportLineItem[], report: BadgeworkReport): TableMatch[] {
  const matches: TableMatch[] = []
  for (const code of BADGEWORK_CODES) {
    const table = report.tables[code]
    if (!table) continue
    const found = matchingItems(items, code)
    const item = found[0]
    if (!item) {
      throw new Error(
        `Program Reports has no Badgework item ${code} — it may have been renamed. Fix the code there, then approve again.`
      )
    }
    if (found.length > 1) {
      throw new Error(
        `Program Reports has more than one Badgework item coded ${code}. Remove the duplicate there, then approve again.`
      )
    }
    const shape = BADGEWORK_SUMMARY_CODES.has(code)
      ? 'ageLevelBreakdown'
      : 'categoryAgeLevelBreakdown'
    if (item.shape !== shape || item.scope !== 'district') {
      throw new Error(
        `Program Reports' Badgework item ${code} is no longer set up the way the website's form expects. Check the item there, then approve again.`
      )
    }

    const unknownColumn = (key: string) =>
      new Error(
        `Program Reports' ${code} no longer has the "${key}" column this report uses. The website's Badgework form needs the same change before this report can be approved.`
      )
    const categoryKeys = new Set(
      (item.categories?.length ? item.categories : DEFAULT_CATEGORY_BREAKDOWN_CATEGORIES).map(
        (c) => c.key
      )
    )
    const levelKeys = new Set(
      (item.ageLevels?.length ? item.ageLevels : DEFAULT_AGE_LEVELS).map((l) => l.key)
    )
    if (shape === 'categoryAgeLevelBreakdown') {
      for (const key of Object.keys(table.categories ?? {})) {
        if (!categoryKeys.has(key)) throw unknownColumn(key)
      }
    }
    const levelMaps = [table.earned, table.population, ...Object.values(table.categories ?? {})]
    for (const levels of levelMaps) {
      for (const key of Object.keys(levels ?? {})) {
        if (!levelKeys.has(key)) throw unknownColumn(key)
      }
    }
    matches.push({ code, table, item })
  }
  return matches
}

function addCounts(current: AgeLevelCounts | undefined, extra: Record<string, number>) {
  const next: AgeLevelCounts = { ...(current ?? {}) }
  for (const [key, value] of Object.entries(extra)) next[key] = (next[key] ?? 0) + value
  return next
}

function writeAt<T>(
  map: Record<string, Record<string, T>> | undefined,
  district: string,
  key: string,
  value: T
): Record<string, Record<string, T>> {
  return { ...(map ?? {}), [district]: { ...(map?.[district] ?? {}), [key]: value } }
}

/** The changed items only, as new objects (in REPORTS.xls order). Replace sets the month's
 *  values to the report's — a blank cell means 0 — while Add sums them key by key. Parts and
 *  tables the report left out are not touched. Throws, changing nothing, when an item is missing,
 *  duplicated, reshaped or lacks a column the report uses. */
export function applyBadgeworkReport(
  items: ProgramReportLineItem[],
  report: BadgeworkReport,
  mode: BadgeworkMergeMode
): ProgramReportLineItem[] {
  const key = monthKey(report.programYear, report.monthIndex)
  const district = report.district

  return matchTables(items, report).map(({ code, table, item }) => {
    const next: ProgramReportLineItem = { ...item }
    const levels = (current: AgeLevelCounts | undefined, value: Record<string, number>) =>
      mode === 'add' ? addCounts(current, value) : { ...value }

    if (BADGEWORK_SUMMARY_CODES.has(code)) {
      if (table.earned) {
        const current = item.districtMonthlyBreakdowns?.[district]?.[key]
        next.districtMonthlyBreakdowns = writeAt(
          item.districtMonthlyBreakdowns,
          district,
          key,
          levels(current, table.earned)
        )
      }
    } else {
      if (table.population) {
        const current = item.districtMonthlyPopulation?.[district]?.[key]
        next.districtMonthlyPopulation = writeAt(
          item.districtMonthlyPopulation,
          district,
          key,
          levels(current, table.population)
        )
      }
      if (table.categories) {
        const current = item.districtMonthlyCategoryBreakdowns?.[district]?.[key]
        let matrix: CategoryAgeLevelCounts
        if (mode === 'add') {
          matrix = { ...(current ?? {}) }
          for (const [category, counts] of Object.entries(table.categories)) {
            matrix[category] = addCounts(matrix[category], counts)
          }
        } else {
          matrix = Object.fromEntries(
            Object.entries(table.categories).map(([category, counts]) => [category, { ...counts }])
          )
        }
        next.districtMonthlyCategoryBreakdowns = writeAt(
          item.districtMonthlyCategoryBreakdowns,
          district,
          key,
          matrix
        )
      }
    }

    if (typeof table.awardedAgainstGoal === 'number') {
      const current = item.districtMonthlyAwardedAgainstGoal?.[district]?.[key] ?? 0
      next.districtMonthlyAwardedAgainstGoal = writeAt(
        item.districtMonthlyAwardedAgainstGoal,
        district,
        key,
        mode === 'add' ? current + table.awardedAgainstGoal : table.awardedAgainstGoal
      )
    }
    return next
  })
}

const anyAboveZero = (counts: Record<string, number> | undefined) =>
  Object.values(counts ?? {}).some((value) => (value ?? 0) > 0)

/** The report's codes where a part it would write already holds a number above 0 for that
 *  district and month — when there are any, staff choose Add or Replace before approving. */
export function codesWithExistingNumbers(
  items: ProgramReportLineItem[],
  report: BadgeworkReport
): BadgeworkCode[] {
  const key = monthKey(report.programYear, report.monthIndex)
  const district = report.district
  return BADGEWORK_CODES.filter((code) => {
    const table = report.tables[code]
    const item = table ? matchingItems(items, code)[0] : undefined
    if (!table || !item) return false
    if (table.earned && anyAboveZero(item.districtMonthlyBreakdowns?.[district]?.[key])) {
      return true
    }
    if (table.population && anyAboveZero(item.districtMonthlyPopulation?.[district]?.[key])) {
      return true
    }
    if (
      table.categories &&
      Object.values(item.districtMonthlyCategoryBreakdowns?.[district]?.[key] ?? {}).some(
        anyAboveZero
      )
    ) {
      return true
    }
    return (
      typeof table.awardedAgainstGoal === 'number' &&
      (item.districtMonthlyAwardedAgainstGoal?.[district]?.[key] ?? 0) > 0
    )
  })
}

/** The report's codes whose item doesn't yet have this exact district name — so staff can spot
 *  a district typed differently there earlier (e.g. "Vigan 1" vs "Vigan I"). */
export function codesWithNewDistrict(
  items: ProgramReportLineItem[],
  report: BadgeworkReport
): BadgeworkCode[] {
  return BADGEWORK_CODES.filter((code) => {
    const item = report.tables[code] ? matchingItems(items, code)[0] : undefined
    return item !== undefined && !districtsFor(item).includes(report.district)
  })
}
