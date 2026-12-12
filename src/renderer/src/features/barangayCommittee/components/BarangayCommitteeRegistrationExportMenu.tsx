import { useTranslation } from 'react-i18next'
import { ExportMenu } from '@/shared/components/ui/ExportMenu'
import { DocumentPreviewModal } from '@/shared/components/ui/DocumentPreviewModal'
import { useDocumentPreview } from '@/shared/hooks/useDocumentPreview'
import { useToast } from '@/app/hooks/useToast'
import {
  exportBarangayCommitteeRegistrationPdf,
  exportBarangayCommitteeRegistrationDocx,
  buildBarangayCommitteeRegistrationPdfDoc,
  type BarangayCommitteeRegistrationExportData
} from '../lib/barangayCommitteeRegistrationExport'

interface BarangayCommitteeRegistrationExportMenuProps {
  registration: BarangayCommitteeRegistrationExportData
}

export function BarangayCommitteeRegistrationExportMenu({
  registration
}: BarangayCommitteeRegistrationExportMenuProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const preview = useDocumentPreview()

  return (
    <>
      <ExportMenu
        label={t('barangayCommitteeRegistration.exportButton')}
        onView={async () => {
          preview.openPreview(await buildBarangayCommitteeRegistrationPdfDoc(registration))
        }}
        onExportPdf={() => {
          exportBarangayCommitteeRegistrationPdf(registration)
          toast.success(t('barangayCommitteeRegistration.toast.exportedPdf'))
        }}
        onExportWord={() => {
          exportBarangayCommitteeRegistrationDocx(registration)
          toast.success(t('barangayCommitteeRegistration.toast.exportedWord'))
        }}
      />
      <DocumentPreviewModal
        open={preview.open}
        onClose={preview.closePreview}
        url={preview.url}
        title={t('barangayCommitteeRegistration.title')}
        onDownloadPdf={() => {
          exportBarangayCommitteeRegistrationPdf(registration)
          toast.success(t('barangayCommitteeRegistration.toast.exportedPdf'))
        }}
        onDownloadWord={() => {
          exportBarangayCommitteeRegistrationDocx(registration)
          toast.success(t('barangayCommitteeRegistration.toast.exportedWord'))
        }}
      />
    </>
  )
}
