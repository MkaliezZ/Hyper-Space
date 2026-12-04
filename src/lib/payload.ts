import config from '@payload-config'
import { getPayload } from 'payload'

export function spacePayload() {
  return getPayload({ config })
}
