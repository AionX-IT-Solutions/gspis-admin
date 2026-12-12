import { Printer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/shared/components/ui/Card'
import { Button } from '@/shared/components/ui/Button'
import { FormField, FieldInput, FieldSelect } from '@/shared/components/ui/FormField'
import type { FormCalibration, PreprintedForm } from '../../../../../shared/printing-types'
import { SectionHeader, SettingRow, StyledSwitch } from './primitives'
import { usePrinterSection } from '../hooks/usePrinterSection'

export function ReceiptPrinterSection() {
  const { t } = useTranslation()
  const {
    printers,
    config,
    loading,
    testing,
    setDeviceName,
    setAutoPrintReceipt,
    setPreprintedReceipts,
    setCalibration,
    handleTestPrint,
    handleAlignmentTest
  } = usePrinterSection()

  const forms: { kind: PreprintedForm; label: string }[] = [
    { kind: 'acknowledgment_receipt', label: t('settings.receiptPrinter.acknowledgmentReceipt') },
    { kind: 'service_invoice', label: t('settings.receiptPrinter.serviceInvoice') },
    { kind: 'sales_invoice', label: t('settings.receiptPrinter.salesInvoice') }
  ]

  const calibrationFields: { key: keyof FormCalibration; label: string }[] = [
    { key: 'widthMm', label: t('settings.receiptPrinter.pageWidth') },
    { key: 'heightMm', label: t('settings.receiptPrinter.pageHeight') },
    { key: 'xMm', label: t('settings.receiptPrinter.offsetX') },
    { key: 'yMm', label: t('settings.receiptPrinter.offsetY') }
  ]

  const options = [
    { value: '', label: t('settings.receiptPrinter.systemDefault') },
    ...printers.map((p) => ({
      value: p.name,
      label: p.isDefault
        ? `${p.displayName} (${t('settings.receiptPrinter.default')})`
        : p.displayName
    }))
  ]

  return (
    <Card
      header={
        <SectionHeader
          icon={<Printer size={18} />}
          title={t('settings.receiptPrinter.title')}
          description={t('settings.receiptPrinter.description')}
        />
      }
      padding="20px"
    >
      <div style={{ maxWidth: 420, marginBottom: 8 }}>
        <FormField label={t('settings.receiptPrinter.printerLabel')}>
          <FieldSelect
            options={options}
            value={config.deviceName ?? ''}
            onChange={(e) => setDeviceName(e.target.value || null)}
            disabled={loading}
          />
        </FormField>
      </div>

      <SettingRow
        label={t('settings.receiptPrinter.autoPrintLabel')}
        description={t('settings.receiptPrinter.autoPrintDesc')}
      >
        <StyledSwitch checked={config.autoPrintReceipt} onCheckedChange={setAutoPrintReceipt} />
      </SettingRow>

      <SettingRow
        label={t('settings.receiptPrinter.preprintedLabel')}
        description={t('settings.receiptPrinter.preprintedDesc')}
      >
        <StyledSwitch checked={config.preprintedReceipts} onCheckedChange={setPreprintedReceipts} />
      </SettingRow>

      {config.preprintedReceipts && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
            {t('settings.receiptPrinter.offsetHelp')}
          </p>
          {forms.map((form) => (
            <div key={form.kind}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{form.label}</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                {calibrationFields.map((field) => (
                  <div key={field.key} style={{ width: 120 }}>
                    <FormField label={field.label}>
                      <FieldInput
                        type="number"
                        step="0.5"
                        value={config.formCalibration[form.kind][field.key]}
                        onChange={(e) =>
                          setCalibration(form.kind, field.key, parseFloat(e.target.value))
                        }
                      />
                    </FormField>
                  </div>
                ))}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleAlignmentTest(form.kind)}
                  loading={testing === form.kind}
                  disabled={testing !== null || loading}
                >
                  {t('settings.receiptPrinter.alignmentTestButton')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16 }}>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleTestPrint}
          loading={testing === 'receipt'}
          disabled={testing !== null || loading}
        >
          {t('settings.receiptPrinter.testButton')}
        </Button>
      </div>

      <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 14 }}>
        {t('settings.receiptPrinter.drawerNote')}
      </p>
    </Card>
  )
}
