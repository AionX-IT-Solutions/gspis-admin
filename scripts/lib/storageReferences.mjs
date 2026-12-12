// Pure helpers for auditStorageFiles.mjs, kept apart so they can be tested without Firebase.

/** Every folder the apps upload into — the same list as storage.rules. */
export const UPLOAD_FOLDERS = [
  'employeePhotos/',
  'employeeDocuments/',
  'councilBoardPhotos/',
  'userPhotos/',
  'dailyCollectionAttachments/',
  'membershipDailyCollectionAttachments/',
  'productImages/'
]

/** A file this new may belong to an upload whose record hasn't saved yet. */
export const RECENT_UPLOAD_MS = 60 * 60 * 1000

/** The Storage path a stored string points at: a path saved as-is, or the object a Firebase
 *  download URL names. Null for anything else, such as an inline image or a plain link. */
export function storagePathOf(value) {
  if (typeof value !== 'string') return null
  if (UPLOAD_FOLDERS.some((folder) => value.startsWith(folder))) return value
  const match = /firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?#]+)/.exec(value)
  return match ? decodeURIComponent(match[1]) : null
}

/** Every Storage path a Firestore document points at, however deep it sits. */
export function storagePathsIn(value, found = new Set()) {
  const path = storagePathOf(value)
  if (path) found.add(path)
  else if (Array.isArray(value)) value.forEach((item) => storagePathsIn(item, found))
  else if (value && typeof value === 'object' && typeof value.toDate !== 'function') {
    Object.values(value).forEach((item) => storagePathsIn(item, found))
  }
  return found
}

/** Files nothing points at, leaving out recent uploads, and paths that point at no file. */
export function compareStorage(files, referenced, now = Date.now()) {
  const names = new Set(files.map((file) => file.name))
  const orphans = files.filter(
    (file) =>
      !file.name.endsWith('/') &&
      !referenced.has(file.name) &&
      now - new Date(file.updated).getTime() > RECENT_UPLOAD_MS
  )
  const missing = [...referenced].filter((path) => !names.has(path))
  return { orphans, missing }
}
