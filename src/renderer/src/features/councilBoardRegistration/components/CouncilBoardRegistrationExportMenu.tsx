import { useTranslation } from 'react-i18next'
import { ExportMenu } from '@/shared/components/ui/ExportMenu'
import { DocumentPreviewModal } from '@/shared/components/ui/DocumentPreviewModal'
import { useDocumentPreview } from '@/shared/hooks/useDocumentPreview'
import { useToast } from '@/app/hooks/useToast'
import {
  exportCouncilBoardRegistrationPdf,
  exportCouncilBoardRegistrationDocx,
  buildCouncilBoardRegistrationPdfDoc,
  type CouncilBoardRegistrationExportData
} from '../lib/councilBoardRegistrationExport'

interface CouncilBoardRegistrationExportMenuProps {
  data: CouncilBoardRegistrationExportData
}

export function CouncilBoardRegistrationExportMenu({
  data
}: CouncilBoardRegistrationExportMenuProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const preview = useDocumentPreview()

  return (
    <>
      <ExportMenu
        label={t('councilBoardRegistration.exportButton')}
        onView={async () => preview.openPreview(await buildCouncilBoardRegistrationPdfDoc(data))}
        onExportPdf={() => {
          exportCouncilBoardRegistrationPdf(data)
          toast.success(t('councilBoardRegistration.toast.exportedPdf'))
        }}
        onExportWord={() => {
          exportCouncilBoardRegistrationDocx(data)
          toast.success(t('councilBoardRegistration.toast.exportedWord'))
        }}
      />
      <DocumentPreviewModal
        open={preview.open}
        onClose={preview.closePreview}
        url={preview.url}
        title={`${t('councilBoardRegistration.title')} — ${data.registration.schoolYear}`}
        onDownloadPdf={() => {
          exportCouncilBoardRegistrationPdf(data)
          toast.success(t('councilBoardRegistration.toast.exportedPdf'))
        }}
        onDownloadWord={() => {
          exportCouncilBoardRegistrationDocx(data)
          toast.success(t('councilBoardRegistration.toast.exportedWord'))
        }}
      />
    </>
  )
}
