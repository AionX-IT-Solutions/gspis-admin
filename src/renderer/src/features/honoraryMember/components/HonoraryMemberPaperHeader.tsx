import { orgHeader } from '@/shared/data/signatories.data'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'

interface HonoraryMemberPaperHeaderProps {
  controlNo: string
  setControlNo: (value: string) => void
  series: string
  setSeries: (value: string) => void
  canManage: boolean
}

// The printed Honorary Member Registration Form's own header: "HMF / Nº" control number
// top-left, "Series" top-right, "Girl Scouts of the Philippines" (set in plain, not bold, type on
// the real form) and the form title — same corner-label convention as OAVF/Career Woman's own
// OavfPaperHeader.
export function HonoraryMemberPaperHeader({
  controlNo,
  setControlNo,
  series,
  setSeries,
  canManage
}: HonoraryMemberPaperHeaderProps) {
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
          fontSize: 10
        }}
      >
        <span>HMF</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>Nº</span>
          <PaperInput
            value={controlNo}
            onChange={(e) => setControlNo(e.target.value)}
            disabled={!canManage}
            style={{ width: 60 }}
          />
        </span>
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
          value={series}
          onChange={(e) => setSeries(e.target.value)}
          disabled={!canManage}
          style={{ width: 45 }}
        />
      </div>
      <div className="paper-org-name" style={{ fontWeight: 400 }}>
        {orgHeader.orgName}
      </div>
      <div className="paper-form-title" style={{ marginTop: 14 }}>
        HONORARY MEMBER REGISTRATION FORM
      </div>
    </div>
  )
}
