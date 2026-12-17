import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { after, describe, it } from 'node:test'

import Hapi from '@hapi/hapi'

const sockets = new Set()
const redisThatRefusesEveryCommand = createServer((socket) => {
  sockets.add(socket)
  socket.on('data', (commands) => {
    const commandCount = String(commands).match(/(^|\r\n)\*\d+\r\n/g).length
    socket.write('-ERR Redis is not ready\r\n'.repeat(commandCount))
  })
})
redisThatRefusesEveryCommand.listen(0, '127.0.0.1')
await once(redisThatRefusesEveryCommand, 'listening')

process.env.REDIS_HOST = '127.0.0.1'
process.env.REDIS_PORT = String(redisThatRefusesEveryCommand.address().port)
process.env.USE_SINGLE_INSTANCE_CACHE = 'true'
process.env.REDIS_TLS = 'false'

const { default: healthRoutes } = await import('../../../src/routes/health.js')
const { redisClient } = await import('../../../src/db/index.js')

after(() => {
  redisClient().disconnect()
  for (const socket of sockets) {
    socket.destroy()
  }
  redisThatRefusesEveryCommand.close()
})

describe('GET /health/ready', () => {
  it('answers 503 not_ready, with no error text, when Redis refuses the ping', { timeout: 10_000 }, async () => {
    const server = Hapi.server()
    server.route(healthRoutes)

    const response = await server.inject({ url: '/health/ready' })

    assert.equal(response.statusCode, 503)
    assert.deepEqual(JSON.parse(response.payload), { status: 'not_ready', database: 'disconnected' })
  })
})
