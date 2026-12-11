import type { EvalSeedSummary } from './seed-eval';

/** The end-of-run summary, as Markdown (printed, and written to docs/evaluation-seed.last-run.md). Never has passwords. */
export function renderSummaryMarkdown(
  summary: EvalSeedSummary,
  host: string,
): string {
  const lines: string[] = [];
  lines.push(`# Evaluation seed - last run`, '');
  lines.push(
    `- Evaluation date D: **${summary.date}**`,
    `- Database host: ${host}`,
    `- Admin A1: ${summary.admin.email} (${summary.admin.id})`,
    '',
  );
  lines.push(
    '## Accounts (password: EVAL_SEED_PASSWORD, never printed here)',
    '',
    '| Seed id | Email | Role | Status | Id | Used for |',
    '|---|---|---|---|---|---|',
  );
  for (const account of summary.accounts) {
    lines.push(
      `| ${account.key} | ${account.email} | ${account.role} | ${account.status} | ${account.id} | ${account.note} |`,
    );
  }
  lines.push(
    '',
    `ACC-LIST: ${summary.accounts.length + 1} accounts (A1 + the rows above).`,
    '',
  );
  lines.push(
    '## Prepared for live scenarios (not seeded; removed by seed:eval:reset)',
    '',
  );
  lines.push(
    `- NEW-MOD email: ${summary.live.newModeratorEmail} (pick the temporary password live)`,
  );
  lines.push(
    `- ACC-S01 live registration email: ${summary.live.registrationEmail}`,
  );
  lines.push(
    `- AL3: ${summary.live.airline}; logo file docs/eval-files/airline-logo.png`,
  );
  lines.push(
    `- H3: ${summary.live.hotel}; photo file docs/eval-files/valid.jpg`,
    '',
  );
  lines.push('## Facts for the TA', '');
  for (const [key, value] of Object.entries(summary.facts))
    lines.push(`- **${key}**: ${value}`);
  lines.push('', '## Ids', '', '| Seed id | Id |', '|---|---|');
  for (const [key, value] of Object.entries(summary.ids))
    lines.push(`| ${key} | ${value} |`);
  lines.push('', '## Stripe (TEST mode)', '');
  lines.push(
    `- PaymentIntents created and confirmed: ${summary.stripe.paymentIntents.length}`,
  );
  for (const intent of summary.stripe.paymentIntents)
    lines.push(`  - ${intent}`);
  lines.push(
    `- Refunds: ${summary.stripe.refunds.length ? summary.stripe.refunds.join('; ') : 'none'}`,
    '',
  );
  return `${lines.join('\n')}\n`;
}
