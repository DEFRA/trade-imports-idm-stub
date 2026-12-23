import { randomUUID } from 'node:crypto'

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

export const alice = {
  sub: 'a1b2c3d4-0001-0001-0001-000000000001',
  email: 'alice.standard@example.com',
  contactId: 'a1b2c3d4-0001-0001-0001-aabbccdd0001'
}
