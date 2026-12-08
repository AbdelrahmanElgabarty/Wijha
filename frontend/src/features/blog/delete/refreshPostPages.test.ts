import { beforeEach, describe, expect, it, vi } from 'vitest';

const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ revalidatePath: (path: string) => revalidatePath(path) }));
const { refreshPostPages } = await import('./refreshPostPages');

beforeEach(() => revalidatePath.mockReset());

describe('refreshPostPages (BLG-04)', () => {
  it('drops the cached post page and author page of a deleted post', async () => {
    await refreshPostPages('64b7f0c2a1b2c3d4e5f60718', '64b7f0c2a1b2c3d4e5f60719');
    expect(revalidatePath.mock.calls).toEqual([['/blog/64b7f0c2a1b2c3d4e5f60718'], ['/authors/64b7f0c2a1b2c3d4e5f60719']]);
  });

  it('ignores anything that is not an id, since anyone can call a server action', async () => {
    await refreshPostPages('../admin', '');
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
