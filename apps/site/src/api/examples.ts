// What the examples of the API reference say, by operation id. A schema alone gives an example no
// one can send: a name of "string", an access level that does not exist. These are values the
// server takes and answers as it writes them, for one instance throughout, so an id in one answer
// is the id the next page shows. examples.run.test.ts sends every request below to the real app
// and compares each answer with what the server gave, so a change of the API fails there first.

export interface OperationExample {
  /** The query parameters the example request sends. */
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: unknown;
  /** The answer on success. */
  readonly response: unknown;
}

const PASSWORD = "your long password";
const OWNER_ID = "dRJ3TLBP1YAzXPYDx53sYfhsUHpWIS4v";
const KEY_ID = "ZwtQ9XVyNGFmqsqNxzyy2fTrx2WZ6zuh";
const DEFAULT_BACKEND_ID = "0608e370-e52f-4059-9edc-0ab5d1cac7d9";
const BACKEND_ID = "fdfe97db-63b4-4b02-9e1e-bc5b9cc23e03";
const FILES_MOUNT_ID = "ae744f83-4982-45dd-8687-115a42bb7d78";
const MOUNT_ID = "e1db9967-1a57-41d4-bd79-993e923b2eae";

const EXPORT_KEY = "dvx_your-export-key";
const ARCHIVE = {
  format: "davloom-export",
  version: 1,
  createdAt: "2026-11-24T09:30:00.000Z",
  iv: "j61JiDQgiB0Aj/7l",
  data: "6apy0D5bOETHKBkXMdh99Xo+lyVE…",
};

const USAGE = { files: 1284, collections: 96, bytes: 412876540 };

/** When the S3 backend was last counted. The total of an instance names its oldest count. */
const MEASURED_AT = 1795510800000;

const BACKENDS = [
  {
    id: DEFAULT_BACKEND_ID,
    name: "Default",
    kind: "durable-object",
    createdAt: "2026-11-24T08:00:00.000Z",
    available: true,
    usage: USAGE,
    status: { state: "answered", ms: 4 },
    // One Durable Object holds 1,000,000,000 bytes, its own records included.
    capacity: 999421696,
    config: {},
    hasSecretKey: false,
  },
  {
    id: BACKEND_ID,
    name: "Photo archive",
    kind: "s3",
    createdAt: "2026-11-24T08:05:00.000Z",
    available: true,
    usage: { files: 0, collections: 0, bytes: 0, measuredAt: MEASURED_AT },
    status: { state: "answered", ms: 38 },
    capacity: null,
    config: {
      endpoint: "https://s3.eu-central-1.amazonaws.com",
      region: "eu-central-1",
      bucket: "family-photos",
      prefix: "",
      forcePathStyle: true,
      accessKeyId: "your-access-key-id",
    },
    hasSecretKey: true,
  },
];

const MOUNTS = [
  {
    id: FILES_MOUNT_ID,
    name: "files",
    backendId: DEFAULT_BACKEND_ID,
    backendKind: "durable-object",
    root: "",
    createdAt: "2026-11-24T08:00:00.000Z",
  },
  {
    id: MOUNT_ID,
    name: "photos",
    backendId: BACKEND_ID,
    backendKind: "s3",
    root: "",
    createdAt: "2026-11-24T08:06:00.000Z",
  },
];

const CHECKS = [
  {
    id: DEFAULT_BACKEND_ID,
    name: "Default",
    available: true,
    latencyMs: 4,
    reason: null,
    checkedAt: "2026-11-24T09:00:00.000Z",
  },
  {
    id: BACKEND_ID,
    name: "Photo archive",
    available: true,
    latencyMs: 38,
    reason: null,
    checkedAt: "2026-11-24T09:00:00.000Z",
  },
];

export const EXAMPLES: Readonly<Record<string, OperationExample>> = {
  getHealth: { response: { status: "ok" } },
  getRegistration: { response: { open: true, tokenRequired: false, passkeys: true } },
  postRegistration: {
    body: { username: "owner", name: "Ada", email: "ada@example.com", password: PASSWORD },
    response: { userId: OWNER_ID },
  },
  postRegistrationImport: {
    body: { key: EXPORT_KEY, file: ARCHIVE },
    response: {
      user: 1,
      account: 1,
      storage_backends: 2,
      mounts: 2,
      apikey: 1,
      dav_properties: 0,
      settings: 1,
    },
  },
  postVerify: { body: { password: PASSWORD }, response: { verified: true } },
  postExport: { response: { key: EXPORT_KEY, file: ARCHIVE } },
  getMe: {
    response: {
      id: OWNER_ID,
      name: "Ada",
      username: "owner",
      email: "ada@example.com",
      twoFactorEnabled: false,
      verifiedAt: 1795507200000,
    },
  },
  getOverview: {
    response: { usage: { ...USAGE, measuredAt: MEASURED_AT }, mounts: MOUNTS, backends: BACKENDS },
  },
  getOperations: {
    response: {
      hours: [
        { start: "2026-11-24T08:00:00.000Z", operations: 412, failed: 1 },
        { start: "2026-11-24T09:00:00.000Z", operations: 87, failed: 0 },
      ],
      errors: [
        {
          id: "2734d7a2-b7c0-4d39-abf0-87b4388a1fba",
          at: "2026-11-24T08:41:12.000Z",
          method: "MOVE",
          path: "/files/draft.txt",
          destination: "/files/reports/draft.txt",
          status: 409,
        },
      ],
    },
  },
  getInstance: {
    response: {
      version: "1.0.0",
      commit: "aa8a50e",
      runtime: "Cloudflare Workers",
      deployment: "Cloudflare",
      region: "FRA",
      database: "Cloudflare D1",
      storageKinds: ["durable-object", "s3"],
    },
  },
  getAudit: {
    query: { limit: "2" },
    response: {
      events: [
        {
          id: "ba4127d3-269c-412b-9f70-64b12c10264d",
          at: "2026-11-24T08:10:00.000Z",
          action: "key.create",
          outcome: "success",
          address: "203.0.113.7",
          target: "Laptop",
          count: 1,
        },
        {
          id: "16e3b961-c30b-413c-be9f-6c0b40621f75",
          at: "2026-11-24T08:06:00.000Z",
          action: "mount.create",
          outcome: "success",
          address: "203.0.113.7",
          target: "photos",
          count: 1,
        },
      ],
      next: "1795507560000.16e3b961-c30b-413c-be9f-6c0b40621f75",
    },
  },
  getOpenapiJson: {
    response: {
      openapi: "3.1.0",
      info: { title: "Davloom management API", version: "1.0.0" },
      paths: { "/api/health": { get: { operationId: "getHealth" } } },
    },
  },
  getKeys: {
    response: [
      {
        id: KEY_ID,
        name: "Laptop",
        start: "dav_mpsSNL",
        access: "read-write",
        paths: ["/files/photos"],
        enabled: true,
        expiresAt: "2027-02-22T08:10:00.000Z",
        createdAt: "2026-11-24T08:10:00.000Z",
        lastUsedAt: null,
      },
    ],
  },
  postKeys: {
    body: { name: "Laptop", access: "read-write", expiresInDays: 90, paths: ["/files/photos"] },
    response: { id: KEY_ID, key: "dav_your-new-key" },
  },
  patchKeysId: { body: { name: "Work laptop" }, response: { id: KEY_ID, name: "Work laptop" } },
  deleteKeysId: { response: { id: KEY_ID } },
  getBackends: { response: BACKENDS },
  postBackends: {
    body: {
      name: "Photo archive",
      kind: "s3",
      config: {
        endpoint: "https://s3.eu-central-1.amazonaws.com",
        region: "eu-central-1",
        bucket: "family-photos",
        accessKeyId: "your-access-key-id",
      },
      secretKey: "your-secret-access-key",
    },
    response: { id: BACKEND_ID },
  },
  patchBackendsId: { body: { name: "Family archive" }, response: { id: BACKEND_ID } },
  deleteBackendsId: { response: { id: BACKEND_ID, filesKept: true } },
  postBackendsCheck: { response: CHECKS },
  postBackendsIdVerify: { response: CHECKS[1] },
  getSettingsStorage: { response: { defaultBackendId: DEFAULT_BACKEND_ID } },
  putSettingsStorage: {
    body: { defaultBackendId: BACKEND_ID },
    response: { defaultBackendId: BACKEND_ID },
  },
  getMounts: { response: MOUNTS },
  postMounts: {
    body: { name: "photos", backendId: BACKEND_ID, root: "" },
    response: { id: MOUNT_ID },
  },
  patchMountsId: { body: { name: "pictures" }, response: { id: MOUNT_ID } },
  deleteMountsId: { response: { id: MOUNT_ID } },
};
