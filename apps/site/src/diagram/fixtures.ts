/** The architecture of Davloom, as the documentation draws it. */
export const ARCHITECTURE_DOT = `digraph {
  rankdir=TB
  label="Davloom architecture"
  clients [label="Clients\\nFinder, rclone, …", shape=ellipse]
  browser [label="Browser\\nDashboard", shape=ellipse]
  subgraph cluster_app { label="apps/api (Elysia)"
    dav [label="/dav/*\\nWebDAV + Basic (API Key)"]
    api [label="/api/*\\nREST + session cookie"]
    auth [label="Better Auth\\n/api/auth/*"]
  }
  engine [label="packages/webdav\\nprotocol engine\\nRequest → Response"]
  core [label="packages/core\\nMounts, key scopes,\\nservices (Effect)", color=accent]
  laws [label="packages/laws\\nBend 2 decisions, proven", color=success]
  subgraph cluster_adapters { label="Adapters"
    storage [label="packages/storage\\nDurable Objects, S3, R2", shape=cylinder]
    database [label="packages/database\\nDrizzle on D1 and Bun SQLite", shape=cylinder]
    authpkg [label="packages/auth\\nBetter Auth"]
  }
  clients -> dav
  browser -> api
  browser -> auth [style=dashed]
  dav -> engine -> core
  api -> core
  auth -> authpkg
  core -> laws [label="decides with"]
  core -> storage [label="Storage Port"]
  core -> database
}
`;
