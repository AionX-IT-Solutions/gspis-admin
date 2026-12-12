import { orgHeader } from '@/shared/data/signatories.data'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'

interface DistrictCommitteePaperHeaderProps {
  controlNo: string
  setControlNo: (value: string) => void
  series: string
  setSeries: (value: string) => void
  canManage: boolean
}

// GSP letterhead + the real form's own top-left "N°/Series" booklet control number and
// top-right "Regional Copy" designation — same corner-label convention as Membership Reports'
// Daily Cash Collection Report (see features/membershipReports/pages/MembershipReports.tsx),
// not Troops' own single "NO." box + Age Level checklist (this form has neither).
export function DistrictCommitteePaperHeader({
  controlNo,
  setControlNo,
  series,
  setSeries,
  canManage
}: DistrictCommitteePaperHeaderProps) {
  return (
    <div className="paper-header">
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: 2,
          fontSize: 10
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          N°{' '}
          <PaperInput
            value={controlNo}
            onChange={(e) => setControlNo(e.target.value)}
            disabled={!canManage}
            style={{ width: 60 }}
          />
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          Series{' '}
          <PaperInput
            value={series}
            onChange={(e) => setSeries(e.target.value)}
            disabled={!canManage}
            style={{ width: 45 }}
          />
        </span>
      </div>
      <div style={{ position: 'absolute', right: 0, top: 2, fontSize: 10 }}>Regional Copy</div>
      <div className="paper-org-name">{orgHeader.orgName}</div>
      <div className="paper-org-sub">National Headquarters</div>
      <div className="paper-org-sub">901 Padre Faura St., Ermita, 1000 Manila</div>
      <div className="paper-form-title">DISTRICT COMMITTEE REGISTRATION FORM</div>
      <div className="paper-region-council">{orgHeader.region}</div>
      <div className="paper-region-council">{orgHeader.council}</div>
    </div>
  )
}
