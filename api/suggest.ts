import { defaultDeps, handle } from '../server/http'
import { suggest } from '../server/handlers'

export const maxDuration = 30
export const POST = handle((req) => suggest(req, defaultDeps()))
