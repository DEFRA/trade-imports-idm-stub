import assert from 'node:assert/strict'
import { once } from 'node:events'
import { describe, it } from 'node:test'

import { newAccount } from '../../test-helpers/accounts.js'
import { generateSigningKey, startStub, stopStub, stubEnvironment } from '../../test-helpers/stub-process.js'
import { withTempFile } from '../../test-helpers/temp-file.js'

async function startUpLogLinesAndExitCode (seedFilePath) {
  const environment = {
    ...stubEnvironment({
      publicUrl: 'http://localhost:3399',
      port: 3399,
      signingKey: generateSigningKey(),
      redis: { host: '127.0.0.1', port: 1 }
    }),
    NODE_ENV: 'production',
    SEED_FILE_PATH: seedFilePath
  }
  const stub = startStub(environment, { stdio: ['ignore', 'pipe', 'inherit'] })
  let output = ''
  stub.stdout.on('data', (chunk) => {
    output += chunk
  })

  try {
    const [exitCode] = await once(stub, 'exit', { signal: AbortSignal.timeout(10_000) })
    const lines = output.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
    return { exitCode, lines }
  } finally {
    await stopStub(stub)
  }
}

describe('stub start-up', () => {
  it('exits with code 1 before connecting to Redis, logging the seed file path and the reason, when the seed file holds two accounts with the same email', { timeout: 30_000 }, async () => {
    const first = newAccount()
    const second = newAccount({ email: first.email })

    await withTempFile(JSON.stringify([first, second]), async (seedFilePath) => {
      const { exitCode, lines } = await startUpLogLinesAndExitCode(seedFilePath)

      assert.equal(exitCode, 1)
      assert.deepEqual(lines.map((line) => line.message), ['Refused to start: the seed file could not be loaded'])
      assert.equal(lines[0]['log.level'], 'fatal')
      assert.deepEqual(lines[0].tenant, { message: `seedFilePath ${seedFilePath}` })
      assert.equal(lines[0].error.message, `Seed file "${seedFilePath}" holds another account with the email of account ${second.sub}`)
    })
  })
})
