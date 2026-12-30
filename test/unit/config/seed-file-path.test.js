import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

import { loadConfigWithSettings } from './load-config.js'

describe('seed file path configuration', () => {
  it("is the repo's data/accounts.json when SEED_FILE_PATH is unset", async () => {
    const config = await loadConfigWithSettings({})

    assert.equal(config.seedFilePath, fileURLToPath(new URL('../../../data/accounts.json', import.meta.url)))
  })

  it('is SEED_FILE_PATH when it is set', async () => {
    const config = await loadConfigWithSettings({ SEED_FILE_PATH: '/seed/accounts.development.json' })

    assert.equal(config.seedFilePath, '/seed/accounts.development.json')
  })
})
