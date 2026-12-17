import assert from 'node:assert/strict'
import test from 'node:test'

const baseUrl = process.env.TEST_BASE_URL || 'http://localhost:3000'

test('GET / says the service is an IDM stub and offers no link that goes nowhere', async () => {
  const response = await fetch(`${baseUrl}/`)
  const page = await response.text()

  assert.equal(response.status, 200)
  assert.match(page, /A stub of Defra Customer Identity \(IDM\) sign-in, for testing the trade imports services\. It is not a real identity service\./)
  assert.doesNotMatch(page, /href="#"/)
})
