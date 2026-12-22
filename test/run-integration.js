import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

import { startRedis } from './support/redis.js'
import { generateSigningKey, startStub, stubEnvironment } from './support/stub-process.js'

const firstPort = Number(process.env.TEST_PORT ?? 3300)
const secondPort = firstPort + 1
const firstBaseUrl = `http://localhost:${firstPort}`
const secondBaseUrl = `http://localhost:${secondPort}`

process.env.TEST_BASE_URL = firstBaseUrl
process.env.TEST_SECOND_BASE_URL = secondBaseUrl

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
    const tests = spawn('npm', ['run', 'test:integration'], { stdio: 'inherit' })
    tests.on('error', reject)
    tests.on('exit', (code) => resolve(code ?? 1))
  })
}

const redis = await startRedis()
const signingKey = generateSigningKey()
const stubs = [firstPort, secondPort].map((port) => startStub(stubEnvironment({ publicUrl: firstBaseUrl, port, signingKey, redis })))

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
