// Observe errors immediately and load the SDK on the first report.
import { startClientErrorReporting } from '@/lib/sentry/client-reporting';

startClientErrorReporting();
