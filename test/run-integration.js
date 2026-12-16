// Orchestrates integration tests:
// - starts a throwaway Redis
// - starts two stub instances sharing it, one signing key and one set of cookie keys
// - waits for both to be ready
// - runs tests
// - cleans up

import { spawn } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

import { startRedis } from './support/redis.js'

const firstPort = Number(process.env.TEST_PORT ?? 3300)
const secondPort = firstPort + 1
const firstBaseUrl = `http://localhost:${firstPort}`
const secondBaseUrl = `http://localhost:${secondPort}`

process.env.TEST_BASE_URL = firstBaseUrl
process.env.TEST_SECOND_BASE_URL = secondBaseUrl
// Dedicated, non-secret client registered only for headless integration test runs
process.env.CLIENT_ID ??= 'integration-test-client'
process.env.CLIENT_SECRET ??= 'integration-test-secret'
process.env.ADMIN_API_KEY ??= 'integration-test-admin-key'

function generateSigningKey () {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return Buffer.from(privateKey.export({ type: 'pkcs8', format: 'pem' })).toString('base64')
}

function stubEnvironment ({ redis, port, signingKey }) {
  return {
    ...process.env,
    PORT: String(port),
    SIGNING_KEY: signingKey,
    PUBLIC_URL: firstBaseUrl,
    REDIS_HOST: redis.host,
    REDIS_PORT: String(redis.port),
    USE_SINGLE_INSTANCE_CACHE: 'true',
    REDIS_TLS: 'false',
    LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
    SEED_FILE_PATH: 'data/accounts.development.json',
    OIDC_COOKIE_KEYS: 'integration-test-cookie-key',
    OIDC_CLIENTS: JSON.stringify([{
      client_id: process.env.CLIENT_ID,
      client_secret: process.env.CLIENT_SECRET,
      redirect_uris: ['http://localhost:3001/cb'],
      post_logout_redirect_uris: ['http://localhost:3001/logout']
    }])
  }
}

function startStub (environment) {
  return spawn(process.execPath, ['src/index.js'], { env: environment, stdio: 'inherit' })
}

async function stopStub (stub) {
  if (stub.exitCode === null) {
    stub.kill('SIGTERM')
    await once(stub, 'exit')
  }
}

async function waitForReadiness (baseUrl) {
  const deadline = Date.now() + 30_000
  let lastError

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/health/ready`)

      if (response.ok) {
        return
      }

      lastError = new Error(`Readiness check returned ${response.status}`)
    } catch (error) {
      lastError = error
    }

    await delay(500)
  }

  throw new Error(`Application did not become ready at ${baseUrl}`, {
    cause: lastError
  })
}

function runIntegrationTests () {
  return new Promise((resolve, reject) => {
    const tests = spawn(process.execPath, ['--test', 'test/integration/*.test.js'], { stdio: 'inherit' })
    tests.on('error', reject)
    tests.on('exit', (code) => resolve(code ?? 1))
  })
}

const redis = await startRedis()
const signingKey = generateSigningKey()
const stubs = [firstPort, secondPort].map((port) => startStub(stubEnvironment({ redis, port, signingKey })))

let exitCode = 0

try {
  await Promise.all([waitForReadiness(firstBaseUrl), waitForReadiness(secondBaseUrl)])
  exitCode = await runIntegrationTests()
} catch (error) {
  console.error(error)
  exitCode = 1
} finally {
  await Promise.all(stubs.map(stopStub))
  await redis.stop()
}

process.exitCode = exitCode
