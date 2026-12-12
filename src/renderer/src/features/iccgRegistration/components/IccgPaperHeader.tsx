import { orgHeader } from '@/shared/data/signatories.data'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'

interface IccgPaperHeaderProps {
  formNo: string
  setFormNo: (value: string) => void
  seriesYear: string
  setSeriesYear: (value: string) => void
  canManage: boolean
}

// GSP letterhead + the real form's own top-left control number and top-right Series Year — this
// form files straight to the Catholic Guiding Section desk at National, same National-addressed
// corner convention as OavfPaperHeader (not the Council-addressed one Troop/District
// Committee's own letterheads use).
export function IccgPaperHeader({
  formNo,
  setFormNo,
  seriesYear,
  setSeriesYear,
  canManage
}: IccgPaperHeaderProps) {
  return (
    <div className="paper-header">
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 2,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 10
        }}
      >
        CGS No.{' '}
        <PaperInput
          value={formNo}
          onChange={(e) => setFormNo(e.target.value)}
          disabled={!canManage}
          style={{ width: 60 }}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          right: 0,
          top: 2,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 10
        }}
      >
        Series{' '}
        <PaperInput
          value={seriesYear}
          onChange={(e) => setSeriesYear(e.target.value)}
          disabled={!canManage}
          style={{ width: 45 }}
        />
      </div>
      <div className="paper-org-name">{orgHeader.orgName}</div>
      <div className="paper-org-sub">National Headquarters</div>
      <div className="paper-org-sub">901 Padre Faura St., Ermita, Manila</div>
      <div className="paper-form-title">CATHOLIC GUIDING SECTION</div>
      <div className="paper-form-title">MEMBERSHIP REGISTRATION FORM</div>
    </div>
  )
}
