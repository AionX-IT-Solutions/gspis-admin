import { PaperInput } from '@/features/troopRegistration/components/PaperField'

interface CouncilBoardPaperHeaderProps {
  controlNo: string
  setControlNo: (value: string) => void
  series: string
  setSeries: (value: string) => void
  region: string
  setRegion: (value: string) => void
  canManage: boolean
}

// The printed form's own header: "Nº"/"Series" booklet control number top-left, "National Copy"
// top-right, the trefoil beside National HQ's own letterhead, the title, then "_____ Region"
// (the blank comes before the printed word) — same corner-label convention as District
// Committee's own DistrictCommitteePaperHeader.
export function CouncilBoardPaperHeader({
  controlNo,
  setControlNo,
  series,
  setSeries,
  region,
  setRegion,
  canManage
}: CouncilBoardPaperHeaderProps) {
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
          Nº{' '}
          <PaperInput
            aria-label="Nº"
            value={controlNo}
            onChange={(e) => setControlNo(e.target.value)}
            disabled={!canManage}
            style={{ width: 60 }}
          />
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          Series{' '}
          <PaperInput
            aria-label="Series"
            value={series}
            onChange={(e) => setSeries(e.target.value)}
            disabled={!canManage}
            style={{ width: 45 }}
          />
        </span>
      </div>
      <div style={{ position: 'absolute', right: 0, top: 2, fontSize: 10 }}>National Copy</div>
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
        <img
          src={`${import.meta.env.BASE_URL}logo-mark.png`}
          alt=""
          style={{ width: 30, height: 30 }}
        />
        <div>
          <div className="paper-org-name">GIRL SCOUTS OF THE PHILIPPINES</div>
          <div className="paper-org-sub">NATIONAL HEADQUARTERS</div>
          <div className="paper-org-sub">901 Padre Faura St. Ermita, 1000 Manila</div>
        </div>
      </div>
      <div className="paper-form-title">COUNCIL BOARD REGISTRATION FORM</div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'baseline',
          gap: 4,
          fontSize: 10.5
        }}
      >
        <PaperInput
          aria-label="Region"
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          disabled={!canManage}
          style={{ width: 160, textAlign: 'center' }}
        />
        <span>Region</span>
      </div>
    </div>
  )
}
