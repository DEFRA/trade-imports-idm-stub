import { tracing } from '@defra/hapi-tracing'
import HapiPino from 'hapi-pino'
import { logger, redactPaths } from '../logging/logger.js'

const tracingHeader = 'x-cdp-request-id'

function requestBindings (request) {
  const traceId = request.headers[tracingHeader]
  return traceId ? { req: request, trace: { id: traceId } } : { req: request }
}

export default async function (server) {
  const healthPaths = new Set(['/health', '/health/live', '/health/ready'])

  await server.register({
    plugin: tracing.plugin,
    options: { tracingHeader }
  })
  await server.register({
    plugin: HapiPino,
    options: {
      instance: logger,
      redact: redactPaths,
      logPayload: false,
      getChildBindings: requestBindings,
      ignoreFunc: (options, request) => healthPaths.has(request.path)
    }
  })
}
