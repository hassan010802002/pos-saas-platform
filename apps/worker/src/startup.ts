export const WORKER_READY_MESSAGE =
  'pos-worker: foundation ready; no queues registered yet\n';

export function announceWorkerReady(write: (message: string) => void): void {
  write(WORKER_READY_MESSAGE);
}
