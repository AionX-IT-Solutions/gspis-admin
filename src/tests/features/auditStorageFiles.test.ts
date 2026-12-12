import { describe, expect, it } from 'vitest'
import {
  compareStorage,
  storagePathOf,
  storagePathsIn
} from '../../../scripts/lib/storageReferences.mjs'

const NOW = Date.parse('2026-11-08T12:00:00.000Z')
const OLD = '2026-11-01T00:00:00.000Z'

describe('reading where a record points in Storage', () => {
  it('reads a path saved as-is', () => {
    expect(storagePathOf('employeePhotos/e1/1.jpg')).toBe('employeePhotos/e1/1.jpg')
  })

  it('reads the file a download URL names', () => {
    const url =
      'https://firebasestorage.googleapis.com/v0/b/gspi.appspot.com/o/userPhotos%2Fu1%2F1.jpg?alt=media&token=x'
    expect(storagePathOf(url)).toBe('userPhotos/u1/1.jpg')
  })

  it('has no file for an inline image or a plain link', () => {
    expect(storagePathOf('data:image/png;base64,AAAA')).toBeNull()
    expect(storagePathOf('https://example.test/a.jpg')).toBeNull()
  })

  it('finds paths however deep a record keeps them', () => {
    const report = {
      date: '2026-11-07',
      attachments: [
        { name: 'scan.pdf', storagePath: 'dailyCollectionAttachments/2026-11-07/1-scan.pdf' }
      ]
    }
    expect([...storagePathsIn(report)]).toEqual([
      'dailyCollectionAttachments/2026-11-07/1-scan.pdf'
    ])
  })

  it('does not walk into a timestamp', () => {
    expect(storagePathsIn({ at: { toDate: () => new Date(), seconds: 1 } }).size).toBe(0)
  })
})

describe('comparing Storage with the records', () => {
  const file = (name: string, updated = OLD) => ({ name, updated })

  it('lists a file nothing points at', () => {
    const { orphans } = compareStorage(
      [file('productImages/1.jpg'), file('productImages/2.jpg')],
      new Set(['productImages/1.jpg']),
      NOW
    )
    expect(orphans.map((f) => f.name)).toEqual(['productImages/2.jpg'])
  })

  it('leaves a recent upload alone, since its record may not have saved yet', () => {
    const { orphans } = compareStorage(
      [file('productImages/2.jpg', '2026-11-08T11:30:00.000Z')],
      new Set(),
      NOW
    )
    expect(orphans).toEqual([])
  })

  it('lists a record that points at a file that is gone', () => {
    const { missing } = compareStorage([], new Set(['userPhotos/u1/1.jpg']), NOW)
    expect(missing).toEqual(['userPhotos/u1/1.jpg'])
  })
})
