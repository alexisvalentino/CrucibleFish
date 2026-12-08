import { defaultDeps, handle } from '../server/http'
import { summary } from '../server/handlers'

export const maxDuration = 60
export const POST = handle((req) => summary(req, defaultDeps()))
