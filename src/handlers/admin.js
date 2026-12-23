import accountRepository from '../repositories/account-repository.js'
import { isGuid } from '../common/guid.js'

function badRequest (h, message) {
  return h.response({ error: 'bad_request', message }).code(400)
}

function notFound (h) {
  return h.response({ error: 'not_found' }).code(404)
}

export async function readAccounts (request, h) {
  if (request.query.email !== undefined) {
    if (request.query.email === '') {
      return badRequest(h, 'The email query parameter must not be empty')
    }
    const account = await accountRepository.findByEmail(request.query.email)
    return account ? h.response(account).code(200) : notFound(h)
  }

  return h.response(await accountRepository.findAll()).code(200)
}

export async function getAccountBySub (request, h) {
  if (!isGuid(request.params.sub)) {
    return badRequest(h, 'The sub path parameter must be a GUID')
  }

  const account = await accountRepository.findBySub(request.params.sub)
  return account ? h.response(account).code(200) : notFound(h)
}
