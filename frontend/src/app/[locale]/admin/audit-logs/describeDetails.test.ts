import { describe, expect, it } from 'vitest';
import { describeDetails } from './AuditLogsClient';

describe('audit log details in words (final test B1/B11)', () => {
  it('turns a before/after pair into "Suspended → Active" and hides the operation id', () => {
    expect(
      describeDetails({ operationId: 'status:6b16f8e5:d995e8c4:6ac0e881', before: { status: 'SUSPENDED' }, after: { status: 'ACTIVE' } }),
    ).toEqual([{ label: 'Status', value: 'Suspended → Active' }]);
  });

  it('labels other keys in words and hides the report id', () => {
    expect(describeDetails({ reportId: '6b1aefc9872811ca1e33a7bc', resolution: 'HIDE', reason: 'Spam links' })).toEqual([
      { label: 'Resolution', value: 'Hide' },
      { label: 'Reason', value: 'Spam links' },
    ]);
  });
});
