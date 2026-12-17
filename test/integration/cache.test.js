import assert from 'node:assert/strict'
import test from 'node:test'

const baseUrl = process.env.TEST_BASE_URL || 'http://localhost:3000'
const adminApiKey = process.env.ADMIN_API_KEY || 'integration-test-admin-key'

for (const cache of ['accounts', 'auth-context']) {
  test(`DELETE /cache/${cache} returns 204 with no response body`, async () => {
    const response = await fetch(`${baseUrl}/cache/${cache}`, { method: 'DELETE', headers: { 'api-key': adminApiKey } })

    assert.equal(response.status, 204)
    assert.equal(await response.text(), '')
  })

  test(`DELETE /cache/${cache} refuses a request without the Admin API key`, async () => {
    const response = await fetch(`${baseUrl}/cache/${cache}`, { method: 'DELETE' })

    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: 'unauthorized' })
  })

  test(`DELETE /cache/${cache} refuses a request with a wrong Admin API key`, async () => {
    const response = await fetch(`${baseUrl}/cache/${cache}`, { method: 'DELETE', headers: { 'api-key': 'wrong-key' } })

    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: 'unauthorized' })
  })
}
