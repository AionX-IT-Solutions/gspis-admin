import { orgHeader } from '@/shared/data/signatories.data'

// GSP letterhead exactly as the printed Barangay Committee Registration Form has it — just the
// centered block. Unlike District Committee's form (see DistrictCommitteePaperHeader), this one
// has no "N°/Series" control number and no copy-type label in its corners, and its
// region/council lines are plain printed text, not underlined blanks.
export function BarangayCommitteePaperHeader() {
  return (
    <div className="paper-header">
      <div className="paper-org-name">{orgHeader.orgName.toUpperCase()}</div>
      <div className="paper-org-sub">NATIONAL HEADQUARTERS</div>
      <div className="paper-org-sub">901 Padre Faura St., Ermita, 1000 Manila</div>
      <div className="paper-form-title">BARANGAY COMMITTEE REGISTRATION FORM</div>
      <div className="paper-org-sub">{orgHeader.region}</div>
      <div className="paper-org-sub">{orgHeader.council}</div>
    </div>
  )
}
