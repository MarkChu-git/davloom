/**
 * Every English word of the site's pages and chrome, by key. Braces hold a placeholder, such as
 * `{label}`, and a tag such as `<code>…</code>` marks words a component renders itself (see
 * RichText). The documentation's own text lives in Markdown files, not here.
 */
export const en = {
  "brand.name": "Davloom",

  "nav.docs": "Docs",
  "nav.api": "API",
  "nav.quickstart": "Quickstart",
  "nav.menu": "Navigation",
  "nav.site": "Site",
  "nav.open": "Open navigation",
  "nav.close": "Close navigation",
  "nav.documentation": "Documentation",
  "nav.apiReference": "API reference",
  "nav.overview": "Overview",

  "theme.toggle": "Toggle color mode",
  "language.label": "Language",
  "github.label": "GitHub",

  "search.trigger": "Search",
  "search.dialog": "Search the documentation and the API reference",
  "search.placeholder": "Search the docs and the API…",
  "search.empty": "Nothing in the documentation matches",

  "doc.onThisPage": "On this page",
  "doc.edit": "Edit this page on GitHub",
  "doc.anchor": "Link to this section",
  "doc.lastUpdated": "Last updated {date}",
  "doc.breadcrumb": "Breadcrumb",
  "doc.actions": "Page actions",
  "doc.copyMarkdown": "Copy Markdown",
  "doc.copied": "Copied",
  "code.copy": "Copy code",
  "doc.example.preview": "Preview",
  "doc.example.markdown": "Markdown",
  "code.copied": "Copied",
  "doc.viewMarkdown": "View as Markdown",
  "doc.openIn": "Open in",
  "doc.openClaude": "Open in Claude",
  "doc.openChatGPT": "Open in ChatGPT",
  "doc.feedback": "Report a problem with this page",
  "doc.suffix": "Davloom",
  "callout.note": "Note",
  "callout.info": "Info",
  "callout.tip": "Tip",
  "callout.important": "Important",
  "callout.warning": "Warning",
  "callout.danger": "Danger",
  "callout.success": "Success",
  "pager.previous": "Previous",
  "pager.next": "Next",
  "pager.link": "{direction}: {label}",

  "ref.suffix": "API reference | Davloom",
  "ref.title": "Management API",
  "ref.description": "Every route of Davloom's management API: what it takes and what it answers.",
  "ref.intro":
    "The Dashboard manages an instance through this API, and so can a script. Every route is under <code>/api</code> on your instance, takes and answers JSON, and is generated from the same schemas the server checks requests with, so the reference cannot drift from what the server does.",
  "ref.authTitle": "Authentication",
  "ref.authBody":
    "Every route needs a session, apart from health, registration and verification. Sign in through Better Auth, keep the session cookie and send it with each request. A request that changes something also sends an <code>origin</code> header naming the instance.",
  "ref.authMore":
    "Better Auth's own routes under <code>/api/auth</code> are not listed here. The <link>Management API</link> page tells how to download the OpenAPI document and lists the error codes.",
  "ref.pathParameters": "Path parameters",
  "ref.queryParameters": "Query parameters",
  "ref.requestBody": "Request body",
  "ref.bodyAsJson": "{type}, as JSON",
  "ref.responses": "Responses",
  "ref.response": "Response {status}",
  "ref.request": "Request",
  "ref.refusal":
    'A refusal answers JSON of the shape <code>{ "error": { "code": "…" } }</code>. The <link>Management API</link> page lists the codes.',
  "ref.public": "Needs no session.",
  "ref.session": "Needs a session: send the cookie of a sign-in. See <link>Authentication</link>.",
  "ref.required": "required",
  "ref.oneOf": "One of",

  "landing.badge": "Runs on the Workers Free plan",
  "landing.title": "Your own WebDAV drive, free on <phrase>Cloudflare Workers</phrase>",
  "landing.lead":
    "Davloom is an open-source WebDAV storage server with a web Dashboard. Deploy it with one button, or self-host it with Docker, and mount it in Finder, Windows Explorer or rclone.",
  "landing.getStarted": "Get started",
  "landing.deploy": "Deploy to Cloudflare",
  "landing.filesAlt":
    "The Files page of the Davloom Dashboard, listing the folders and files of a Mount",
  "landing.stat.rfc": "WebDAV Class 1 and 2",
  "landing.stat.cost": "on Cloudflare Workers Free",
  "landing.stat.backends": "kinds of storage backend",
  "landing.stat.license": "open source, self-hostable",
  "landing.features.title": "Everything a drive needs, nothing it does not",
  "landing.features.lead":
    "A protocol engine that clients trust, keys you can scope, and storage you choose.",
  "landing.feature.webdav.title": "WebDAV Class 1 and 2",
  "landing.feature.webdav.text":
    "Every RFC 4918 method, LOCK and UNLOCK included. Finder, Windows Explorer and rclone mount it read-write, and it passes every litmus suite.",
  "landing.feature.keys.title": "API Keys for clients",
  "landing.feature.keys.text":
    "Each key is Read Only or Read / Write, may expire, and may be limited to some Mounts or folders. The administrator's password never works over WebDAV.",
  "landing.feature.storage.title": "Storage backends",
  "landing.feature.storage.text":
    "Cloudflare Durable Objects (the free default), Cloudflare R2, or any S3-compatible store. A Mount publishes a backend, or a folder in one, at /dav/<mount>/.",
  "landing.feature.proven.title": "Proven decisions",
  "landing.feature.proven.text":
    "The rules that decide an outcome without I/O are written in Bend 2 and proven. The code that runs is compiled from the code that was proven.",
  "landing.feature.free.title": "Free on Cloudflare Workers",
  "landing.feature.free.text":
    "Runs on the Workers Free plan with no payment method. One button creates the Worker, its D1 database and its Durable Objects in your account.",
  "landing.feature.dashboard.title": "A careful Dashboard",
  "landing.feature.dashboard.text":
    "English and Simplified Chinese, light and dark mode, from a phone to a wide screen. Two-step verification and passkeys, and a fresh check before anything that destroys data.",
  "landing.run.title": "Run it where you like",
  "landing.run.lead":
    "The same Dashboard and the same WebDAV address, on Cloudflare or on a machine you control.",
  "landing.run.cloudflare": "Cloudflare Workers Free",
  "landing.run.cloudflareText":
    "Select the button. Cloudflare copies the repository into your account, creates the Worker, its D1 database and its Durable Objects, asks for one secret, and deploys.",
  "landing.run.guide": "Read the guide",
  "landing.run.docker": "Docker",
  "landing.run.dockerComment":
    "# First write deploy/docker/.env and point Davloom at RustFS, as the Docker page shows.",
  "landing.run.dockerGuide": "Docker guide",
  "landing.dashboard.title": "Manage it from the browser",
  "landing.dashboard.lead":
    "Create keys with their own access and scope, and publish storage backends as Mounts.",
  "landing.dashboard.credentialsAlt":
    "The Credentials page: API Keys with their access, scope, expiry and status",
  "landing.dashboard.storageAlt":
    "The Storage and Mounts page: a Durable Objects backend, an S3-compatible backend and their Mounts",
  "landing.connect.title": "Mount it anywhere WebDAV works",
  "landing.connect.lead":
    "Create an API Key on Credentials, then use it as the password. The username can be anything.",
  "landing.connect.button": "Connect a client",
  "landing.footer.license":
    "Davloom is open source under the GNU Affero General Public License, version 3 only.",
  "landing.footer.docs": "Documentation",

  "notFound.title": "Page not found",
  "notFound.body":
    "The page you are looking for does not exist, or it has moved. Start again from the home page, the documentation or the API reference.",
  "notFound.home": "Back to the home page",

  "meta.title": "Davloom: your own WebDAV drive",
  "meta.description":
    "Davloom is an open-source WebDAV storage server with a web Dashboard. It runs free on Cloudflare Workers or self-hosted with Docker.",
} as const;
