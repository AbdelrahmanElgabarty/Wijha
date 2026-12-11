import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'fs';
import { resolve } from 'path';
import { databaseHost } from '../demo-seed/seed-demo';
import { EVAL_ACCOUNTS } from './eval-data';
import {
  assertStripeTestKey,
  EvalSeedStripeError,
  StripeTestConfirmer,
} from './eval-stripe';
import { EvalSeedSummary, ReapplyResult } from './seed-eval';
import { renderSummaryMarkdown } from './summary';

/**
 *   npm run seed:eval -- --date YYYY-MM-DD --yes      every Seed List row for evaluation date D
 *   npm run seed:eval:reset -- --date YYYY-MM-DD --yes  removes live-created rows, then seeds again
 *   npm run seed:eval:reapply -- --yes [--fx-fail]       U4 lock, S1 session, HOLD-F5, today's FX rates
 */
type Mode = 'seed' | 'reset' | 'reapply';

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index >= 0) return process.argv[index + 1];
  const inline = process.argv.find((arg) => arg.startsWith(`${name}=`));
  return inline?.slice(name.length + 1);
}

async function main(): Promise<void> {
  const mode = (process.argv[2] ?? 'seed') as Mode;
  if (!['seed', 'reset', 'reapply'].includes(mode))
    throw new Error(`Unknown mode ${mode}`);
  const uri =
    typeof process.env.MONGODB_URI === 'string' ? process.env.MONGODB_URI : '';
  if (!/^mongodb(\+srv)?:\/\//.test(uri))
    throw new EvalSeedStripeError('MONGODB_URI is not set in backend/.env.');
  const date = argValue('--date');
  const host = databaseHost(uri);
  if (mode !== 'reapply' && !date)
    throw new EvalSeedStripeError(
      `--date YYYY-MM-DD (the evaluation date D) is required: npm run seed:eval${mode === 'reset' ? ':reset' : ''} -- --date 2026-12-12 --yes`,
    );
  const what = {
    seed: `the evaluation Seed List for D = ${date} (real Stripe TEST payments and refunds)`,
    reset: `a reset of the evaluation data for D = ${date}: live-created rows removed, every seeded row restored`,
    reapply:
      "the expiring rows: U4 lock, S1 inactive session, HOLD-F5, today's FX rates",
  }[mode];
  process.stdout.write(`Target database host: ${host}\n`);
  const fresh = process.argv.includes('--fresh');
  if (fresh && mode !== 'seed')
    throw new EvalSeedStripeError('--fresh is only for seed:eval.');
  if (fresh) {
    // Dry run or not, show exactly what --fresh would delete (read-only connection, no app started).
    const { createConnection } = await import('mongoose');
    const { planFreshWipe } = await import('./seed-eval');
    const connection = await createConnection(uri, {
      autoIndex: false,
      autoCreate: false,
      serverSelectionTimeoutMS: 10_000,
    }).asPromise();
    try {
      printPlan(await planFreshWipe(connection));
    } finally {
      await connection.close();
    }
  }
  if (!process.argv.includes('--yes')) {
    process.stdout.write(
      `This writes ${what}.\nNothing was written. Run it again with --yes to go ahead.\n`,
    );
    return;
  }
  const stripeKey = assertStripeTestKey(process.env.STRIPE_SECRET_KEY);
  // The seed sends no email: the eval accounts use a reserved .test domain.
  for (const name of ['BREVO_API_KEY', 'SMTP_HOST']) delete process.env[name];
  const { readAdminSeedConfig } =
    await import('../admin/seed/admin-seed.config');
  let adminConfig: ReturnType<typeof readAdminSeedConfig> | undefined;
  try {
    adminConfig = readAdminSeedConfig(process.env);
  } catch (error) {
    // --fresh deletes the admin too, so A1 must be re-creatable from ADMIN_SEED_* before anything is deleted.
    if (fresh) throw error;
  }

  const { AppModule } = await import('../app.module');
  const seed = await import('./seed-eval');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    if (mode === 'reapply') {
      const result = await seed.runEvalReapply(app, {
        dropTodaysFx: process.argv.includes('--fx-fail'),
      });
      printReapply(result);
      return;
    }
    const { password, generated } = seed.evalPassword(process.env);
    const options = {
      date: date!,
      password,
      confirmer: new StripeTestConfirmer(stripeKey),
      adminConfig,
    };
    if (fresh) {
      seed.assertSeedPreconditions(date!);
      await seed.assertReferenceData(app);
      const { getConnectionToken } = await import('@nestjs/mongoose');
      const db = app.get<import('mongoose').Connection>(getConnectionToken());
      const plan = await seed.planFreshWipe(db);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const dir =
        process.env.EVAL_SEED_BACKUP_DIR ||
        resolve(
          process.platform === 'win32' ? 'D:\\travel-work' : process.cwd(),
          `db-backup-${stamp}`,
        );
      process.stdout.write(
        `Backing up ${plan.length} collections to ${dir} ...\n`,
      );
      await seed.backupAndWipe(db, plan, dir);
      process.stdout.write(
        `Backup written and verified; ${plan.reduce((sum, row) => sum + row.count, 0)} documents deleted. Reference data and FX cache kept.\n`,
      );
    }
    const summary =
      mode === 'reset'
        ? await seed.runEvalReset(app, options)
        : await seed.runEvalSeed(app, options);
    if ('removed' in summary) {
      const removed = (summary as { removed: string[] }).removed;
      process.stdout.write(
        `Removed live-created rows: ${removed.length ? removed.join(', ') : 'none'}\n`,
      );
    }
    printSummary(summary, host);
    process.stdout.write(
      generated
        ? `\nPassword of every eval account (shown only now, keep it safe; set EVAL_SEED_PASSWORD to choose one): ${password}\n`
        : '\nPassword of every eval account: the value of EVAL_SEED_PASSWORD (or DEMO_SEED_PASSWORD).\n',
    );
    const file = resolve(
      process.cwd(),
      '..',
      'docs',
      'evaluation-seed.last-run.md',
    );
    try {
      writeFileSync(file, renderSummaryMarkdown(summary, host));
      process.stdout.write(`Written (no passwords): ${file}\n`);
    } catch {
      process.stdout.write(
        'Could not write docs/evaluation-seed.last-run.md; the summary above has the same content.\n',
      );
    }
    process.stdout.write(
      'Right before the slot run:  npm run seed:eval:reapply -- --yes\n',
    );
  } finally {
    await app.close();
  }
}

function printPlan(plan: { name: string; count: number }[]): void {
  process.stdout.write(
    '--fresh would delete every document of these collections (reference data and exchangeRates are kept):\n',
  );
  for (const row of plan)
    process.stdout.write(`  ${row.name.padEnd(28)} ${row.count}\n`);
  process.stdout.write(
    `  total: ${plan.reduce((sum, row) => sum + row.count, 0)} documents\n`,
  );
}

function printSummary(summary: EvalSeedSummary, host: string): void {
  process.stdout.write(renderSummaryMarkdown(summary, host));
}

function printReapply(result: ReapplyResult): void {
  const u2 = EVAL_ACCOUNTS.find((account) => account.key === 'U2')!.email;
  process.stdout.write(
    `U4 (${result.u4.email}) is locked: 5 failed logins, lock until ${result.u4.lockedUntil} (15 minutes).\n` +
      `HOLD-F5: booking ${result.holdF5.bookingId}, PENDING_PAYMENT until ${result.holdF5.holdExpiresAt}, PaymentIntent ${result.holdF5.paymentIntentId}.\n` +
      `FX1: ${result.fx}\n\n` +
      `S1 - inactive session of U2 (${u2}), last activity ${result.s1.lastActivity} (more than 30 minutes ago).\n` +
      'Shown ONCE, not saved anywhere. In the browser (DevTools > Application > Cookies, on the BACKEND origin) set:\n' +
      `  access_token  (path /)          = ${result.s1.accessToken}\n` +
      `  refresh_token (path /api/auth)  = ${result.s1.refreshToken}\n` +
      'then open any signed-in page: the app answers 401 and sends you to the login page.\n' +
      `Or from a terminal:  curl -i -X POST <backend>/api/auth/refresh --cookie "refresh_token=<refresh_token above>"  -> 401\n`,
  );
}

void main().catch((error: unknown) => {
  // Never print the database URI, keys, or driver errors (they can contain documents).
  const name = error instanceof Error ? error.constructor.name : '';
  const safe =
    error instanceof HttpException || /EvalSeed|Stripe|AdminSeed/.test(name);
  const message = safe
    ? (error as Error).message
    : 'database or service operation failed. Check MONGODB_URI, network access and the logs above.';
  process.stderr.write(`Evaluation seed stopped: ${message}\n`);
  process.exitCode = 1;
});
