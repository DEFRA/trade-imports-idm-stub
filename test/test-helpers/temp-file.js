import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

export async function withTempFile (content, fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'idm-stub-'))
  const filePath = path.join(dir, 'file.json')
  writeFileSync(filePath, content)
  try {
    return await fn(filePath)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
