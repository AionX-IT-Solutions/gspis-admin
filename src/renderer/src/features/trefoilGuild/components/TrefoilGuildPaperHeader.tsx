import { orgHeader } from '@/shared/data/signatories.data'
import { PaperInput, PaperValue } from '@/features/troopRegistration/components/PaperField'

interface TrefoilGuildPaperHeaderProps {
  controlNo: string
  setControlNo: (value: string) => void
  series: string
  setSeries: (value: string) => void
  canManage: boolean
}

/** "Northern Luzon Region" → "Northern Luzon" — the form prints the word "Region"/"Council"
 *  itself after its blank, so only the name goes on the line. */
function withoutTrailingWord(value: string, word: string): string {
  return value.toLowerCase().endsWith(` ${word.toLowerCase()}`)
    ? value.slice(0, -(word.length + 1))
    : value
}

// GSP letterhead exactly as the printed Trefoil Guild Registration Form has it: the booklet's own
// "Nº/Series" control number top-left and "National Copy" top-right (same corner convention as
// District Committee's own DistrictCommitteePaperHeader), the centered all-caps letterhead with
// no trefoil, then "______ Region" / "______ Council" as blanks with the word printed after.
export function TrefoilGuildPaperHeader({
  controlNo,
  setControlNo,
  series,
  setSeries,
  canManage
}: TrefoilGuildPaperHeaderProps) {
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
          <span style={{ fontSize: 14, fontWeight: 700 }}>Nº</span>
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
      <div style={{ position: 'absolute', right: 0, top: 22, fontSize: 10, fontWeight: 700 }}>
        National Copy
      </div>
      <div className="paper-org-name">{orgHeader.orgName.toUpperCase()}</div>
      <div className="paper-org-sub">NATIONAL HEADQUARTERS</div>
      <div className="paper-org-sub">901 Padre Faura St., Ermita, Manila</div>
      <div className="paper-form-title" style={{ marginTop: 14 }}>
        TREFOIL GUILD REGISTRATION FORM
      </div>
      <div className="paper-org-sub">
        <PaperValue style={{ width: 150, textAlign: 'center' }}>
          {withoutTrailingWord(orgHeader.region, 'Region')}
        </PaperValue>{' '}
        <span style={{ display: 'inline-block', width: 42, textAlign: 'left' }}>Region</span>
      </div>
      <div className="paper-org-sub">
        <PaperValue style={{ width: 150, textAlign: 'center' }}>
          {withoutTrailingWord(orgHeader.council, 'Council')}
        </PaperValue>{' '}
        <span style={{ display: 'inline-block', width: 42, textAlign: 'left' }}>Council</span>
      </div>
    </div>
  )
}
