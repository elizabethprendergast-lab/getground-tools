// Local test run: prints the message instead of sending it.
// set -a; source ~/.secrets/traffic_monitor.env; set +a; HUBSPOT_ACCESS_TOKEN="$(cat ~/.secrets/hubspot_token)" node traffic-checks/broken-links-worker/run-local.mjs --dry
import { run } from './index.js';
const s = await run(process.env, { dry: process.argv.includes('--dry') });
console.log(s.text ?? '', '\n', JSON.stringify({ ...s, text: undefined }));
