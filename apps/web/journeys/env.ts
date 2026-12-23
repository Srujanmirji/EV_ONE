import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Fixed values for the local journey stack. Playwright loads the config in
 * every process, so nothing here may be random.
 */
export const WEB_ORIGIN = "http://127.0.0.1:3000"; // LOCAL_EMAIL_ORIGIN
export const API_PORT = 4200;
export const MEDIA_PORT = 4201;
export const WORK_DIR = join(tmpdir(), "evone-journeys");
export const INBOX = join(WORK_DIR, "inbox");
export const stateFile = (name: string) => join(WORK_DIR, `${name}.json`);
export const RUN_FILE = join(WORK_DIR, "run.txt");
