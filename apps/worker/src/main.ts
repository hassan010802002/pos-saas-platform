import { announceWorkerReady } from './startup.js';

announceWorkerReady((message) => {
  process.stdout.write(message);
});
