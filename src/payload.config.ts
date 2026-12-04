import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { Locations, Media, Memberships, Messages, Organizations, People, Releases, Showcase, Tasks, Users } from './collections'

const srcDir = path.dirname(fileURLToPath(import.meta.url))

export default buildConfig({
  secret: process.env.PAYLOAD_SECRET ?? '',
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URL },
    push: false,
    migrationDir: path.join(srcDir, 'migrations'),
  }),
  admin: {
    user: Users.slug,
    importMap: { baseDir: srcDir },
    components: { afterNavLinks: ['/components/StudioLink#StudioLink'] },
  },
  collections: [Users, Organizations, Locations, Memberships, Tasks, People, Showcase, Media, Releases, Messages],
  upload: { limits: { fileSize: 8 * 1024 * 1024 } },
  typescript: { outputFile: path.join(srcDir, 'payload-types.ts') },
  sharp,
})
