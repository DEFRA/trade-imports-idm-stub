import Hapi from '@hapi/hapi'
import config from './config/index.js'
import { registerPlugins } from './plugins/index.js'
import routes from './routes/index.js'
import { connect, disconnect } from './db/index.js'
import { seedAccountsFromFile } from './repositories/seed-accounts-from-file.js'
import logger from './logging/logger.js'
import { assertAdminApiKeyConfigured } from './admin/auth.js'

assertAdminApiKeyConfigured(config.adminApiKey)

const server = Hapi.server({
  port: config.port,
  host: config.host
})

try {
  await seedAccountsFromFile(config.seedFilePath)
} catch (error) {
  logger.fatal({ err: error, tenant: { message: `seedFilePath ${config.seedFilePath}` } }, 'Refused to start: the seed accounts file could not be loaded')
  process.exit(1)
}

await connect()

await registerPlugins(server, config)

server.route(routes)

process.on('unhandledRejection', error => {
  logger.fatal({ err: error }, 'Unhandled rejection')
  process.exit(1)
})

process.on('SIGINT', async () => {
  logger.info('Shutting down...')
  await server.stop()
  await disconnect()
  process.exit(0)
})

process.on('SIGTERM', async () => {
  logger.info('Shutting down...')
  await server.stop()
  await disconnect()
  process.exit(0)
})

await server.start()
logger.info({ tenant: { message: `discoveryUrl ${config.oidc.issuer}${config.oidc.metadataPath}` } }, 'OIDC discovery document available')

export default server
