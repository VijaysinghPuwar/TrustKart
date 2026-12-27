import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const RESOURCES = fileURLToPath(new URL('../../backend/src/main/resources/', import.meta.url))

/** SHA-256 over the files the API seeds its catalog from, so a saved copy made from older files is noticed. */
export function catalogFingerprint() {
  const hash = createHash('sha256')
  for (const dir of ['demo', 'catalog']) {
    const files = readdirSync(RESOURCES + dir, { recursive: true }).map(String).filter((f) => f.endsWith('.json'))
    for (const file of files.sort()) hash.update(`${dir}/${file}\n`).update(readFileSync(`${RESOURCES}${dir}/${file}`))
  }
  return hash.digest('hex')
}
