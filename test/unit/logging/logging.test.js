import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { describe, it } from 'node:test'

const traceId = 'trace-from-cdp'
const idTokenHint = 'id-token-that-must-not-be-logged'
const adminApiKey = 'admin-key-that-must-not-be-logged'

const serveTwoRequests = `
  import Hapi from '@hapi/hapi'
  import registerLogging from './src/plugins/logging.js'
  import { logger } from './src/logging/logger.js'

  const server = Hapi.server()
  await registerLogging(server)
  server.route({
    method: 'GET',
    path: '/{any*}',
    handler: (request) => {
      logger.info('Handled the request')
      request.logger.info('Handled the request, through its own logger')
      return 'ok'
    }
  })
  server.route({ method: 'GET', path: '/health/ready', handler: () => 'ok' })
  await server.inject({
    url: '/b2c_1a_signupsignin/oidc/session/end?id_token_hint=${idTokenHint}',
    headers: { 'x-cdp-request-id': '${traceId}', 'api-key': '${adminApiKey}' }
  })
  await server.inject({ url: '/health/ready' })
`

function productionLogLines () {
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', serveTwoRequests], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production', USE_SINGLE_INSTANCE_CACHE: 'true', LOG_LEVEL: 'info' },
    encoding: 'utf8'
  })
  assert.equal(run.status, 0, run.stderr)
  return run.stdout.trim().split('\n')
}

describe('production request logging', () => {
  const writtenLines = productionLogLines()
  const lines = writtenLines.map((line) => JSON.parse(line))

  it('writes the handler lines and one access line, and no line for the health check', () => {
    assert.equal(lines.length, 3)
    assert.equal(lines[0].message, 'Handled the request')
    assert.equal(lines[1].message, 'Handled the request, through its own logger')
    assert.match(lines[2].message, /^\[response\] get \/b2c_1a_signupsignin\/oidc\/session\/end 200 /)
  })

  it('writes each line in ECS for this service, carrying the CDP request id as its trace id once', () => {
    for (const [index, line] of lines.entries()) {
      assert.equal(line['ecs.version'], '8.10.0')
      assert.equal(line['service.name'], 'trade-imports-idm-stub')
      assert.deepEqual(line.trace, { id: traceId })
      assert.equal(writtenLines[index].split('"trace"').length, 2)
    }
  })

  it('leaves the query string, with its id_token_hint, and the api-key header out of the log', () => {
    for (const line of writtenLines) {
      assert.equal(line.includes(idTokenHint), false)
      assert.equal(line.includes(adminApiKey), false)
    }
  })
})
