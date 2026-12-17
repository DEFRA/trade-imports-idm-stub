import { randomUUID } from 'node:crypto'

import { createCache } from '../../src/cache/cache.js'
import { createAccountRepository } from '../../src/repositories/account-repository.js'

export function newAccount (overrides = {}) {
  const sub = randomUUID()
  return {
    sub,
    email: `user-${sub}@example.test`,
    contactId: randomUUID(),
    uniqueReference: randomUUID(),
    crn: `crn-${sub}`,
    firstName: 'Test',
    ...overrides
  }
}

export function createTestAccountRepository (redis) {
  return createAccountRepository({ getRedisClient: () => redis, cache: createCache({ maxEntries: 20 }) })
}
