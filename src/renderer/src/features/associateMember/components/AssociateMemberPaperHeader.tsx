import { PaperInput } from '@/features/troopRegistration/components/PaperField'

interface AssociateMemberPaperHeaderProps {
  amfNumber: string
  setAmfNumber: (value: string) => void
  series: string
  setSeries: (value: string) => void
  canManage: boolean
}

// The printed Associate Member Registration Form's own header: "AMF Nº" control number on one
// line top-left (not stacked like the HMF's "HMF / Nº"), the bare trefoil centered with no org
// name beside it, "Series" top-right, then the form title — same corner-label convention as
// HonoraryMemberPaperHeader.
export function AssociateMemberPaperHeader({
  amfNumber,
  setAmfNumber,
  series,
  setSeries,
  canManage
}: AssociateMemberPaperHeaderProps) {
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
        <span>AMF</span>
        <span style={{ fontSize: 14, fontWeight: 700 }}>Nº</span>
        <PaperInput
          value={amfNumber}
          onChange={(e) => setAmfNumber(e.target.value)}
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
          value={series}
          onChange={(e) => setSeries(e.target.value)}
          disabled={!canManage}
          style={{ width: 45 }}
        />
      </div>
      <img
        src={`${import.meta.env.BASE_URL}logo-mark.png`}
        alt=""
        style={{ display: 'block', width: 32, height: 32, margin: '0 auto' }}
      />
      <div className="paper-form-title" style={{ marginTop: 10 }}>
        ASSOCIATE MEMBER REGISTRATION FORM
      </div>
    </div>
  )
}
