import { feathers, type HookContext, type NextFunction } from 'feathers'
import { Forbidden } from 'feathers/errors'
import type { Knex } from 'knex'
import type { AccessControl } from '../access/control'
import type { Guard } from '../access/guard'
import { selectRecords } from '../access/records'
import {
  readScanMetadata,
  readSessionMetadata,
  readSubjectMetadata,
  readTaskMetadata
} from '../bids'
import type { DatasetManager } from '../datasets/manager'
import { logger } from '../logger'
import { DatasetService } from './datasets'
import { DerivativeService } from './derivatives'
import { EventService } from './events'
import { FileService } from './files'
import { GlmResultService } from './glm'
import { MetadataService } from './metadata'
import { MonitoredService } from './monitored'
import { RefreshService } from './refresh'
import { ScanService } from './scans'
import { SidecarService } from './sidecars'
import type { AccessParams } from './table'

const readOnly = { methods: ['find', 'get'] }

export function createApp(
  db: Knex,
  manager: DatasetManager,
  control: AccessControl,
  guard: Guard
) {
  const app = feathers()
  const events = new EventService(async (headers) => {
    const { access } = await guard.check(headers)
    const records =
      access === 'everything'
        ? db('datasets')
        : selectRecords(db, 'datasets', access)
    return new Set((await records.select('id')).map(({ id }) => id))
  })
  const datasets = new DatasetService(db, control, guard.readOnly)
  app.use('bids/datasets', datasets, readOnly)
  app.use('bids/refresh', new RefreshService(manager, datasets), {
    methods: ['create']
  })
  app.use(
    'bids/subjects',
    new MetadataService(db, 'subjects', ['name'], readSubjectMetadata),
    readOnly
  )
  app.use(
    'bids/sessions',
    new MetadataService(
      db,
      'sessions',
      ['subject', 'name'],
      readSessionMetadata
    ),
    readOnly
  )
  app.use(
    'bids/tasks',
    new MetadataService(db, 'tasks', ['name'], readTaskMetadata),
    readOnly
  )
  const scans = new ScanService(db, 'scans', ['path'], readScanMetadata)
  app.use('bids/scans', scans, readOnly)
  app.use('bids/sidecars', new SidecarService(scans), { methods: ['get'] })
  app.use(
    'bids/glmresults',
    new GlmResultService(db, 'glmresults', ['path']),
    readOnly
  )
  app.use('bids/files', new FileService(db, 'files', ['path']), readOnly)
  app.use('events', events, { methods: ['find'] })
  app.use('bids/derivatives', new DerivativeService(manager, datasets), {
    methods: ['create', 'remove']
  })
  app.use('bids/monitored', new MonitoredService(manager, control), {
    methods: ['find', 'create', 'remove']
  })
  app.hooks({
    around: {
      all: [
        async ({ path, params }: HookContext, next: NextFunction) => {
          // Internal calls have no provider, and no restrictions
          if (params.provider) {
            const { access, canManage } = await guard.check(params.headers)
            if (path === 'bids/monitored' && !canManage)
              throw new Forbidden('You are not allowed to manage the datasets')
            Object.assign(params, { access, canManage } satisfies AccessParams)
          }
          await next()
        }
      ]
    }
  })
  for (const event of ['indexed', 'removed'] as const)
    manager.on(event, (change) => {
      events.publish(event, change).catch(logger.error)
    })
  return { app, events, datasets }
}
