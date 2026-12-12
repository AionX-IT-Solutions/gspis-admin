import { useTranslation } from 'react-i18next'
import type { CardsIssued } from '../types/troopRegistration.types'
import { PaperInput } from './PaperField'
import { RegistrationSignatureBlock } from './RegistrationSignatureBlock'

interface RegistrationProcessingBoxProps {
  troopNo: string
  setTroopNo: (value: string) => void
  cardsIssued: CardsIssued
  setCardsIssued: (value: CardsIssued) => void
  girlsIdCardSeriesYear: string
  setGirlsIdCardSeriesYear: (value: string) => void
  adultsIdCardSeriesYear: string
  setAdultsIdCardSeriesYear: (value: string) => void
  troopFee: string
  setTroopFee: (value: string) => void
  processedByName: string
  setProcessedByName: (value: string) => void
  processedByDate: string
  setProcessedByDate: (value: string) => void
  approvedByName: string
  setApprovedByName: (value: string) => void
  approvedByDate: string
  setApprovedByDate: (value: string) => void
  canManage: boolean
}

// The right footer box — Troop No./Cards Issued/ID Series Year/Troop Fee, then the stacked
// Processed By/Approved By signatures. No Thinking Day Fee line here — the real form's box only
// has these 5 lines (see troopRegistrationExport.ts's comment on that fix); it's edited from
// the non-paper rate-setting strip on the page instead, alongside the per-member fee rates.
export function RegistrationProcessingBox({
  troopNo,
  setTroopNo,
  cardsIssued,
  setCardsIssued,
  girlsIdCardSeriesYear,
  setGirlsIdCardSeriesYear,
  adultsIdCardSeriesYear,
  setAdultsIdCardSeriesYear,
  troopFee,
  setTroopFee,
  processedByName,
  setProcessedByName,
  processedByDate,
  setProcessedByDate,
  approvedByName,
  setApprovedByName,
  approvedByDate,
  setApprovedByDate,
  canManage
}: RegistrationProcessingBoxProps) {
  const { t } = useTranslation()

  return (
    <div>
      {/* Invisible spacer matching RegistrationRemittanceBox's "COUNCIL ACTION REMITTANCE"
          caption line — this column has no caption of its own, so without it "Troop No."
          would sit a full line above "A. GSP Membership Fee" instead of level with it. */}
      <div className="paper-caption-box" aria-hidden="true" style={{ visibility: 'hidden' }}>
        &nbsp;
      </div>
      <div>
        {t('troopRegistration.form.troopNo')}{' '}
        <PaperInput
          value={troopNo}
          onChange={(e) => setTroopNo(e.target.value)}
          disabled={!canManage}
          style={{ width: 140, display: 'inline-block' }}
        />
      </div>
      <div className="paper-section-gap">{t('troopRegistration.form.cardsIssuedLabel')}</div>
      {/* Girls' From/To and Adults' From/To each read as one flowing "Group: From __ to __"
          unit on a single line — matching troopRegistrationExport.ts's own drawFillLine
          grouping on the printed form exactly — sized to actually fit the .paper-footer-grid
          column's ~415px width without wrapping (see globals.css), not just kept from wrapping
          mid-group. */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'nowrap', alignItems: 'baseline' }}>
        <span
          style={{ display: 'inline-flex', gap: 4, alignItems: 'baseline', flexWrap: 'nowrap' }}
        >
          <strong>{t('troopRegistration.form.girlsCardsGroup')}</strong>
          {t('troopRegistration.form.girlsCardsFrom')}{' '}
          <PaperInput
            value={cardsIssued.girlsFrom ?? ''}
            onChange={(e) => setCardsIssued({ ...cardsIssued, girlsFrom: e.target.value })}
            disabled={!canManage}
            style={{ width: 45, display: 'inline-block' }}
          />
          {t('troopRegistration.form.girlsCardsTo')}{' '}
          <PaperInput
            value={cardsIssued.girlsTo ?? ''}
            onChange={(e) => setCardsIssued({ ...cardsIssued, girlsTo: e.target.value })}
            disabled={!canManage}
            style={{ width: 45, display: 'inline-block' }}
          />
        </span>
        {/* flex: 1, and its own last blank ("to") flex: 1 too — stretches this whole group
            (and, inside it, just that trailing blank) to the row's own right edge, matching
            the ID Card Series Year row below it and the left column's DCCR No./Branch Code
            rows, instead of stopping at an arbitrary fixed width. */}
        <span
          style={{
            display: 'inline-flex',
            flex: 1,
            gap: 4,
            alignItems: 'baseline',
            flexWrap: 'nowrap'
          }}
        >
          <strong>{t('troopRegistration.form.adultsCardsGroup')}</strong>
          {t('troopRegistration.form.adultsCardsFrom')}{' '}
          <PaperInput
            value={cardsIssued.adultsFrom ?? ''}
            onChange={(e) => setCardsIssued({ ...cardsIssued, adultsFrom: e.target.value })}
            disabled={!canManage}
            style={{ width: 45, display: 'inline-block' }}
          />
          {t('troopRegistration.form.adultsCardsTo')}
          <PaperInput
            value={cardsIssued.adultsTo ?? ''}
            onChange={(e) => setCardsIssued({ ...cardsIssued, adultsTo: e.target.value })}
            disabled={!canManage}
            style={{ flex: 1 }}
          />
        </span>
      </div>
      {/* nowrap, not wrap — both fields read as one line on the real form; each blank's own
          width is trimmed (a series year only ever needs 4 digits) so both actually fit one
          line at this column's width instead of the second one wrapping onto its own line. */}
      <div
        className="paper-section-gap"
        style={{ display: 'flex', gap: 8, flexWrap: 'nowrap', alignItems: 'baseline' }}
      >
        <span>
          {t('troopRegistration.form.girlsIdCardSeriesYear')}{' '}
          <PaperInput
            value={girlsIdCardSeriesYear}
            onChange={(e) => setGirlsIdCardSeriesYear(e.target.value)}
            disabled={!canManage}
            style={{ width: 45, display: 'inline-block' }}
          />
        </span>
        <span style={{ flex: 1, display: 'flex', alignItems: 'baseline', gap: 4 }}>
          {t('troopRegistration.form.adultsIdCardSeriesYear')}
          <PaperInput
            value={adultsIdCardSeriesYear}
            onChange={(e) => setAdultsIdCardSeriesYear(e.target.value)}
            disabled={!canManage}
            style={{ flex: 1 }}
          />
        </span>
      </div>
      {/* A flex row (unlike every other line here) so .paper-remit-amount's own
          margin-left: auto actually pushes the value flush to the column's right edge —
          matching the export's own Troop Fee treatment (double-underlined, right-aligned),
          not left sitting right after the label the way a plain block row would leave it. */}
      <div className="paper-section-gap" style={{ display: 'flex', alignItems: 'baseline' }}>
        <span>{t('troopRegistration.form.troopFee')}</span>
        <span className="paper-remit-amount double">
          ₱
          <PaperInput
            type="number"
            value={troopFee}
            onChange={(e) => setTroopFee(e.target.value)}
            disabled={!canManage}
            style={{ width: 60, textAlign: 'right', display: 'inline-block' }}
          />
        </span>
      </div>

      {/* Pinned to the bottom of the column (see .paper-footer-grid-remit in globals.css) so
          this pair lands on the same line as RegistrationRemittanceBox's own trailing
          ROR/DCCR + Date of Deposit/Branch Code rows, regardless of which column's content
          above runs longer. */}
      <div style={{ marginTop: 'auto' }}>
        <RegistrationSignatureBlock
          label={t('troopRegistration.form.processedByName')}
          roleLabel={t('troopRegistration.form.registrationProcessor')}
          name={processedByName}
          setName={setProcessedByName}
          date={processedByDate}
          setDate={setProcessedByDate}
          canManage={canManage}
        />
        <RegistrationSignatureBlock
          label={t('troopRegistration.form.approvedByName')}
          roleLabel={t('troopRegistration.form.councilExecutive')}
          name={approvedByName}
          setName={setApprovedByName}
          date={approvedByDate}
          setDate={setApprovedByDate}
          canManage={canManage}
        />
      </div>
    </div>
  )
}
