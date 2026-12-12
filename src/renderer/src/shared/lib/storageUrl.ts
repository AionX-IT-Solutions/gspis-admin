/** Whether an image reference is a file in Firebase Storage, as opposed to an image kept inline in
 *  the document itself or a link to somewhere else, neither of which has a file to delete. */
export function isStorageFileUrl(url: string | undefined): url is string {
  return !!url && url.includes('firebasestorage.googleapis.com')
}
