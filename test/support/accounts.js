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
