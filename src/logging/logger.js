import { getTraceId } from '@defra/hapi-tracing'
import { ecsFormat } from '@elastic/ecs-pino-format'
import pino from 'pino'
import config from '../config/index.js'

export const redactPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["api-key"]',
  'req.query',
  'res.headers["set-cookie"]',
  'client_secret',
  'password'
]

const format = config.isProduction
  ? ecsFormat({ serviceName: 'trade-imports-idm-stub' })
  : { transport: { target: 'pino-pretty', options: { colorize: true } } }

export const loggerOptions = {
  level: config.log.level,
  redact: redactPaths,
  ...format,
  mixin (mergeObject, level, instance) {
    const traceId = getTraceId()
    if (!traceId || instance.bindings().trace) {
      return {}
    }
    return { trace: { id: traceId } }
  }
}

export const logger = pino(loggerOptions)

export default logger
