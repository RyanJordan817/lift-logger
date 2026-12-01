/// <reference types="node" />

import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { clerkMiddleware, getAuth } from '@clerk/express'
import 'dotenv/config'
import { createApp } from './app.js'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}

const adapter = new PrismaPg({ connectionString: databaseUrl })
const prisma = new PrismaClient({ adapter })

const app = createApp({
  prisma,
  authenticationMiddleware: clerkMiddleware(),
  getUserId: (req) => getAuth(req).userId,
})

const port = Number(process.env.PORT) || 3001

app.listen(port, () => {
  console.log(`Server running at http://localhost:${String(port)}`)
})
