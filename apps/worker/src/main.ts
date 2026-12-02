/** Worker process bootstrap. Queue processors are added in the background-processing phase. */
const service = 'pos-worker';
process.stdout.write(`${service}: foundation ready; no queues registered yet\n`);
