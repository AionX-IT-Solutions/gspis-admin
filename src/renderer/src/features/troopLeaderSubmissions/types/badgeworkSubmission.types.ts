import type { LeaderSubmissionBase } from './leaderSubmissionBase.types'

// A district's monthly Badgework report filed by a member on gspis-website (collection
// `badgeworkSubmissions`). Mirrors gspis-website's src/lib/badgework/types.ts field for field.
// Codes, category keys and age-level keys are the seeded Program Reports ones
// (programReports.store.ts SEED_LINE_ITEMS), which approval writes into.

export type BadgeworkCode =
  | '1.b.1'
  | '1.1'
  | '1.b.2'
  | '1.b.2.1'
  | '1.b.3'
  | '1.b.3.1'
  | '1.b.4'
  | '1.b.4.1'

/** The tables in REPORTS.xls order — each summary followed by its detail table. */
export const BADGEWORK_CODES: readonly BadgeworkCode[] = [
  '1.b.1',
  '1.1',
  '1.b.2',
  '1.b.2.1',
  '1.b.3',
  '1.b.3.1',
  '1.b.4',
  '1.b.4.1'
]

/** Age level × "No. of Girls Earned Badges" tables (Program Reports shape 'ageLevelBreakdown');
 *  the rest are category detail tables ('categoryAgeLevelBreakdown'). */
export const BADGEWORK_SUMMARY_CODES: ReadonlySet<BadgeworkCode> = new Set<BadgeworkCode>([
  '1.b.1',
  '1.b.2',
  '1.b.3',
  '1.b.4'
])

/** Only filled cells are present; a part with nothing filled is left out. */
export interface BadgeworkTable {
  /** Summary tables only: No. of Girls Earned Badges, by age level. */
  earned?: Record<string, number>
  /** Detail tables only: Total No. of Girls, by age level. */
  population?: Record<string, number>
  /** Detail tables only: category key → age level → count. */
  categories?: Record<string, Record<string, number>>
  awardedAgainstGoal?: number
}

export interface LeaderBadgeworkSubmission extends LeaderSubmissionBase {
  source?: 'website'
  district: string
  /** e.g. '2026-2027' (July–June). */
  programYear: string
  /** 0 = July … 11 = June, the same index Program Reports' monthKey uses. */
  monthIndex: number
  coverage: 'district' | 'troop'
  coverageName?: string
  tables: Partial<Record<BadgeworkCode, BadgeworkTable>>
}
