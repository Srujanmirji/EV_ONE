// S3-shaped stand-in for photo storage, shared with the API integration tests.
// Node strips the types; nothing is kept after the process ends.
import { mediaFixture } from "../../api/test/media-fixture.ts";

await mediaFixture(
  process.env.JOURNEY_WEB_ORIGIN,
  Number(process.env.JOURNEY_MEDIA_PORT),
);
