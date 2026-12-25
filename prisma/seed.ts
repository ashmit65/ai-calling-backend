import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient({ adapter: new PrismaPg(new Pool({ connectionString: process.env.DATABASE_URL })) });

async function main() {
  const email = process.env.DEMO_EMAIL?.toLowerCase();
  const password = process.env.DEMO_PASSWORD;
  if (!email || !password) throw new Error('DEMO_EMAIL and DEMO_PASSWORD must be configured');
  const clientId = process.env.DEMO_CLIENT_ID;
  if (!clientId) throw new Error('DEMO_CLIENT_ID must be configured');
  const client = await prisma.client.upsert({ where: { id: clientId }, update: {}, create: { id: clientId, name: 'Acme Support', supportPhone: '+91 9876543210' } });
  await prisma.user.upsert({ where: { email }, update: { passwordHash: await bcrypt.hash(password, 12), clientId: client.id, active: true }, create: { email, passwordHash: await bcrypt.hash(password, 12), name: 'Demo User', role: 'CLIENT_ADMIN', clientId: client.id } });
  console.log(`Demo user ready: ${email}`);
}

main().finally(() => prisma.$disconnect());
