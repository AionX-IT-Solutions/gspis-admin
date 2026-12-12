import { orgHeader } from '@/shared/data/signatories.data'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'

interface OavfPaperHeaderProps {
  controlNo: string
  setControlNo: (value: string) => void
  series: string
  setSeries: (value: string) => void
  canManage: boolean
}

// GSP letterhead + the real form's own top-left "OAVF No." and top-right "Series Year" —
// printed under National Headquarters (this form files straight to National, not the Council's
// own regional office the way Troop/District Committee's own letterheads do), same corner-label
// convention as DistrictCommitteePaperHeader otherwise.
export function OavfPaperHeader({
  controlNo,
  setControlNo,
  series,
  setSeries,
  canManage
}: OavfPaperHeaderProps) {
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
        OAVF No.{' '}
        <PaperInput
          value={controlNo}
          onChange={(e) => setControlNo(e.target.value)}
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
        Series Year{' '}
        <PaperInput
          value={series}
          onChange={(e) => setSeries(e.target.value)}
          disabled={!canManage}
          style={{ width: 45 }}
        />
      </div>
      <div className="paper-org-name">{orgHeader.orgName}</div>
      <div className="paper-org-sub">National Headquarters</div>
      <div className="paper-org-sub">Manila</div>
      <div className="paper-form-title">OTHER ADULT VOLUNTEER</div>
      <div className="paper-form-title">CAREER/PROFESSIONAL WOMAN MEMBER REGISTRATION FORM</div>
    </div>
  )
}
