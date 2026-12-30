import 'dotenv/config';
import { createInterface } from 'node:readline';
import bcrypt from 'bcryptjs';
import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaClient } from '../lib/generated/prisma/client';

const MIN_PASSWORD_LENGTH = 12;

function readHiddenLine(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      const rl = createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: false,
      });
      process.stdout.write(prompt);
      rl.once('line', (line) => {
        rl.close();
        resolve(line);
      });
      rl.once('error', reject);
      return;
    }

    process.stdout.write(prompt);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';

    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
    };

    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          process.stdout.write('\n');
          cleanup();
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          process.stdout.write('\n');
          cleanup();
          reject(new Error('Aborted by user'));
          return;
        }
        if (char === '\u007f' || char === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
          }
          continue;
        }
        value += char;
      }
    };

    stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    throw new Error(
      'Do not pass the password as a command-line argument. Run `npm run admin:set-password` and enter it when prompted.',
    );
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  const newPassword = await readHiddenLine('Enter new admin password (min 12 chars): ');
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Admin password must be at least ${MIN_PASSWORD_LENGTH} characters long`);
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  const adapter = new PrismaNeon({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });

  try {
    const result = await prisma.users.updateMany({
      where: { role: 'ADMIN' },
      data: {
        password_hash: passwordHash,
        token_version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      throw new Error('No ADMIN user found in database');
    }

    process.stdout.write(
      `Admin password updated successfully (${result.count} account(s) updated, existing sessions invalidated).\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Failed to update admin password: ${message}\n`);
  process.exit(1);
});
