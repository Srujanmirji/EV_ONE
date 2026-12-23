# One image for the API (default command) and the worker
# (node apps/api/dist/worker.js). Build from the repository root.
# The tag matches .node-version; pnpm's engineStrict rejects any other Node.
FROM node:24.18.0-bookworm-slim

# Prisma's migrate engine needs OpenSSL, which the slim image omits.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && npm install --global pnpm@11.20.0

WORKDIR /app
COPY . .

# ponytail: dev dependencies stay in the image because the release step needs
# the Prisma CLI. Split into a pruned runtime stage if image size matters.
RUN CI=true pnpm install --frozen-lockfile --filter "@evone/api..." \
  && pnpm --filter @evone/db generate \
  && pnpm --filter "@evone/api..." build

# Never let `pnpm run` try to reinstall inside a running container.
ENV NODE_ENV=production \
  pnpm_config_verify_deps_before_run=false

USER node
CMD ["node", "apps/api/dist/main.js"]
