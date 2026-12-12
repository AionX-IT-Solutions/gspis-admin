import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getConfig, saveConfig } from '../../main/services/printing/printerConfigStore'
import { DEFAULT_FORM_CALIBRATION } from '../../shared/printing-types'

vi.mock('electron', () => ({
  app: { getPath: () => process.env.PRINTER_CONFIG_TEST_DIR }
}))

function savedFile(contents: unknown): void {
  const dir = process.env.PRINTER_CONFIG_TEST_DIR as string
  writeFileSync(join(dir, 'printer-config.json'), JSON.stringify(contents), 'utf-8')
}

beforeEach(() => {
  process.env.PRINTER_CONFIG_TEST_DIR = mkdtempSync(join(tmpdir(), 'printer-config-'))
})

afterEach(() => {
  rmSync(process.env.PRINTER_CONFIG_TEST_DIR as string, { recursive: true, force: true })
})

describe('saved printer settings', () => {
  it('fills in the real receipts unless told otherwise, on a fresh install', () => {
    expect(getConfig().preprintedReceipts).toBe(true)
  })

  it('does the same for a config saved before the setting existed', () => {
    savedFile({ deviceName: 'EPSON LX-310', autoPrintReceipt: false })
    expect(getConfig()).toMatchObject({
      deviceName: 'EPSON LX-310',
      autoPrintReceipt: false,
      preprintedReceipts: true
    })
  })

  it('respects someone turning it off for plain paper', () => {
    savedFile({ preprintedReceipts: false })
    expect(getConfig().preprintedReceipts).toBe(false)
  })

  it('keeps every booklet calibrated when only one was ever saved', () => {
    const service_invoice = { widthMm: 212, heightMm: 141, xMm: 1, yMm: -2 }
    savedFile({ formCalibration: { service_invoice } })
    expect(getConfig().formCalibration).toEqual({ ...DEFAULT_FORM_CALIBRATION, service_invoice })
  })

  it('reads back what was saved', () => {
    saveConfig({ deviceName: 'EPSON LX-310' })
    expect(getConfig().deviceName).toBe('EPSON LX-310')
  })
})
