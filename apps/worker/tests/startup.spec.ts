import { describe, expect, it, vi } from 'vitest';
import { announceWorkerReady, WORKER_READY_MESSAGE } from '../src/startup.js';

describe('Worker startup', () => {
  it('announces readiness once using the expected message', () => {
    const write = vi.fn<(message: string) => void>();

    announceWorkerReady(write);

    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(WORKER_READY_MESSAGE);
  });
});
