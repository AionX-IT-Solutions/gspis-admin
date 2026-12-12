// Read-only audit of Firebase Storage against Firestore, plus the shared data the two apps used to
// read differently. Changes nothing unless --delete is given, which then removes only the orphan
// files it just listed.
//
// Usage:
//   node scripts/auditStorageFiles.mjs            # report only
//   node scripts/auditStorageFiles.mjs --delete   # report, then delete the orphan files listed
//
// Prerequisites: serviceAccountKey.json at the repo root, like the other scripts here.

import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { compareStorage, storagePathsIn } from './lib/storageReferences.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '..')

function storageBucketName(projectId) {
  const envPath = join(repoRoot, '.env')
  if (existsSync(envPath)) {
    const line = readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .find((l) => l.startsWith('VITE_FIREBASE_STORAGE_BUCKET='))
    if (line)
      return line
        .split('=')[1]
        .trim()
        .replace(/^["']|["']$/g, '')
  }
  return `${projectId}.appspot.com`
}

/** Shared data that one app used to read differently from the other. Both apps now read all of
 *  these, but the counts show what's still stored the old way. */
function dataChecks(docsByCollection) {
  const checks = []
  const items = docsByCollection.get('programReportLineItems') ?? []
  checks.push([
    'Program report items still holding a bare 12-month list (old mobile shape)',
    items.filter(
      (d) => Array.isArray(d.data.monthlyCounts) || Array.isArray(d.data.monthlyBreakdowns)
    )
  ])
  checks.push([
    'Program log entries saved without `values` (old mobile shape)',
    items.filter((d) => (d.data.entries ?? []).some((e) => !e.values))
  ])
  const mappings = docsByCollection.get('budgetSourceMappings') ?? []
  checks.push([
    'Budget source rules admin ignores (troopPayment or a single rentalSpaceId, saved on mobile)',
    mappings.filter((d) =>
      (d.data.rules ?? []).some(
        (rule) => (rule.sourceTypes ?? []).includes('troopPayment') || rule.rentalSpaceId
      )
    )
  ])
  const sales = docsByCollection.get('sales') ?? []
  checks.push([
    'Sales rung up on mobile (now read by admin too)',
    sales.filter((d) => typeof d.data.orderNumber === 'string')
  ])
  return checks
}

async function main() {
  const shouldDelete = process.argv.includes('--delete')
  const keyPath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ?? join(repoRoot, 'serviceAccountKey.json')
  if (!existsSync(keyPath)) {
    console.error(`Service account key not found at: ${keyPath}`)
    process.exit(1)
  }
  const serviceAccount = JSON.parse(readFileSync(keyPath, 'utf8'))
  const bucketName = storageBucketName(serviceAccount.project_id)
  initializeApp({ credential: cert(serviceAccount), storageBucket: bucketName })
  const db = getFirestore()
  const bucket = getStorage().bucket()

  console.log(`Reading every Firestore collection and the ${bucketName} bucket...`)
  const referenced = new Set()
  const docsByCollection = new Map()
  for (const collection of await db.listCollections()) {
    const snap = await collection.get()
    const docs = snap.docs.map((doc) => ({ id: doc.id, data: doc.data() }))
    docsByCollection.set(collection.id, docs)
    for (const doc of docs) storagePathsIn(doc.data, referenced)
  }

  const [files] = await bucket.getFiles()
  const listed = files.map((f) => ({
    name: f.name,
    updated: f.metadata.updated,
    size: Number(f.metadata.size ?? 0)
  }))
  const { orphans, missing } = compareStorage(listed, referenced)

  console.log(`\n${listed.length} files in Storage, ${referenced.size} referenced by Firestore.`)
  console.log(`\nOrphan files, nothing points at them (${orphans.length}):`)
  for (const f of orphans)
    console.log(`  ${f.name}  ${Math.round(f.size / 1024)} KB  updated ${f.updated}`)
  console.log(`\nRecords pointing at a file that is gone (${missing.length}):`)
  for (const path of missing) console.log(`  ${path}`)

  console.log('\nShared data still stored the old way:')
  for (const [label, docs] of dataChecks(docsByCollection)) {
    console.log(
      `  ${label}: ${docs.length}${
        docs.length
          ? `  (${docs
              .slice(0, 5)
              .map((d) => d.id)
              .join(', ')}${docs.length > 5 ? ', ...' : ''})`
          : ''
      }`
    )
  }

  if (!shouldDelete) {
    console.log(
      orphans.length
        ? '\nNothing was deleted. Run again with --delete to remove the orphan files above.'
        : ''
    )
    return
  }
  for (const f of orphans) {
    await bucket.file(f.name).delete()
    console.log(`  deleted ${f.name}`)
  }
  console.log(`\nDeleted ${orphans.length} orphan files.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
