import config from '../config/index.js'
import { getAccountBySub, readAccounts } from '../handlers/admin.js'
import { requireAdminApiKey } from '../admin/auth.js'

export const adminRoute = (method, path, handler) => ({
  method,
  path,
  options: { pre: [{ method: requireAdminApiKey(config.adminApiKey) }] },
  handler
})

export default [
  adminRoute('GET', '/admin/accounts', readAccounts),
  adminRoute('GET', '/admin/accounts/{sub}', getAccountBySub)
]
