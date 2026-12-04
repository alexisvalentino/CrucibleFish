import { defaultDeps, handle } from '../server/http'
import { research } from '../server/handlers'

export const maxDuration = 30
export const POST = handle((req) => research(req, defaultDeps()))
