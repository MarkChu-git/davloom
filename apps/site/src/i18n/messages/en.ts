/**
 * Every English word of the site's pages and chrome, by key. Braces hold a placeholder, such as
 * `{label}`, and a tag such as `<code>…</code>` marks words a component renders itself (see
 * RichText). The documentation's own text lives in Markdown files, not here.
 */
export const en = {
  "brand.name": "Davloom",

  "nav.docs": "Documentation",
  "nav.api": "API reference",
  "nav.quickstart": "Setup guide",
  "nav.menu": "Menu",
  "nav.site": "Main pages",
  "nav.open": "Open menu",
  "nav.close": "Close menu",
  "nav.documentation": "Documentation",
  "nav.apiReference": "API reference",
  "nav.overview": "API overview",

  "theme.toggle": "Switch between light and dark mode",
  "language.label": "Change language",
  "github.label": "Source code on GitHub",

  "search.trigger": "Search docs",
  "search.dialog": "Search the documentation and the API reference",
  "search.placeholder": "Type to search the docs and API reference…",
  "search.empty": "No results. Try a different or shorter word.",

  "doc.onThisPage": "Sections on this page",
  "doc.edit": "Edit this page on GitHub",
  "doc.anchor": "Link to this section",
  "doc.lastUpdated": "Last updated {date}",
  "doc.breadcrumb": "You are here",
  "doc.actions": "Page actions",
  "doc.copyMarkdown": "Copy page as Markdown",
  "doc.copied": "Copied to clipboard",
  "code.copy": "Copy code",
  "doc.example.preview": "Result",
  "doc.example.markdown": "Markdown source",
  "code.copied": "Copied to clipboard",
  "doc.viewMarkdown": "View page as Markdown",
  "doc.openIn": "Ask AI or view source",
  "doc.openClaude": "Ask Claude about this page",
  "doc.openChatGPT": "Ask ChatGPT about this page",
  "doc.feedback": "Report a problem with this page",
  "doc.suffix": "Davloom",
  "diagram.name": "Diagram",
  "diagram.failed":
    "This diagram could not be drawn. Tell us with “Report a problem with this page” below the text.",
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
    "The Dashboard manages an instance (your Davloom installation) through this API, and so can a script. Every route is under <code>/api</code> on your instance, takes and answers JSON, and is generated from the same schemas the server checks requests with, so the reference cannot drift from what the server does. Files live in a backend (a place that stores them); a Mount publishes a backend, or a folder in it, as a WebDAV address.",
  "ref.authTitle": "Authentication",
  "ref.authBody":
    "Every route needs a session (a signed-in state), apart from health, registration and verification. Sign in through Better Auth, the sign-in library Davloom uses, keep the session cookie and send it with each request. A request that changes something also sends an <code>origin</code> header naming the instance.",
  "ref.authMore":
    "Better Auth's own routes under <code>/api/auth</code> are not listed here. The <link>Management API guide</link> explains how to download the OpenAPI document (a machine-readable description of every route) and lists the error codes.",
  "ref.pathParameters": "Path parameters",
  "ref.queryParameters": "Query parameters",
  "ref.requestBody": "Request body",
  "ref.bodyAsJson": "JSON body of type {type}",
  "ref.responses": "Responses",
  "ref.response": "Example response ({status})",
  "ref.request": "Example request",
  "ref.refusal":
    'A refusal answers JSON of the shape <code>{ "error": { "code": "…" } }</code>. The <link>Management API guide</link> lists the codes.',
  "ref.public": "No sign-in needed.",
  "ref.session":
    "Sign-in required: send the session cookie you got when signing in. See <link>Authentication</link>.",
  "ref.required": "required",
  "ref.oneOf": "One of",

  "landing.badge": "Runs free on Cloudflare, no card needed",
  "landing.title": "Your own WebDAV drive, free on <phrase>Cloudflare Workers</phrase>",
  "landing.lead":
    "Davloom is open-source file storage that you run yourself. It speaks WebDAV, so Finder, Windows Explorer and rclone (a command-line file tool) can open it like a network drive, and a web Dashboard manages it. Deploy it with one button, or self-host it with Docker.",
  "landing.getStarted": "Set up Davloom",
  "landing.deploy": "Deploy to Cloudflare",
  "landing.filesAlt":
    "The Files page of the Davloom Dashboard, listing the folders and files of one Mount (a named storage location)",
  "landing.stat.rfc": "WebDAV standard, fully supported",
  "landing.stat.cost": "to run on Cloudflare's free plan",
  "landing.stat.backends": "storage options for your files",
  "landing.stat.license": "open source, run it yourself",
  "landing.features.title": "Everything a drive needs, nothing it does not",
  "landing.features.lead":
    "Works with the apps you already use, keys you can limit, and storage you choose.",
  "landing.feature.webdav.title": "Opens like a network drive",
  "landing.feature.webdav.text":
    "Davloom implements every method of WebDAV (RFC 4918, Class 1 and 2, locking included), the standard that Finder, Windows Explorer and rclone use for remote files. They open it read-write, and it passes every suite of litmus, the standard WebDAV compliance test.",
  "landing.feature.keys.title": "A separate key for each app",
  "landing.feature.keys.text":
    "Create an API Key for each app or device. A key is Read Only or Read / Write, may expire, and may be limited to certain folders. The administrator's password never works over WebDAV.",
  "landing.feature.storage.title": "Choose where files are stored",
  "landing.feature.storage.text":
    "Store files in Cloudflare Durable Objects (Cloudflare's built-in storage, free, the default), Cloudflare R2, or any S3-compatible store. A Mount then publishes a storage location, or one folder in it, as a WebDAV address such as /dav/photos/.",
  "landing.feature.proven.title": "Rules proven correct",
  "landing.feature.proven.text":
    "The rules that decide what is allowed, with no file or network access involved, are written in Bend 2, a language that supports mathematical proof, and proven. The code that runs is compiled from the code that was proven.",
  "landing.feature.free.title": "Free on Cloudflare",
  "landing.feature.free.text":
    "Runs on Cloudflare's free plan with no payment method. One button creates everything in your Cloudflare account: the app itself (a Worker), a database (D1) and the storage (Durable Objects).",
  "landing.feature.dashboard.title": "A web Dashboard to manage it",
  "landing.feature.dashboard.text":
    "Available in English and Simplified Chinese, in light and dark mode, from a phone to a wide screen. Sign in with two-step verification or passkeys, and confirm your identity again before anything that deletes data.",
  "landing.run.title": "Run it where you like",
  "landing.run.lead":
    "The same Dashboard and the same WebDAV address, on Cloudflare or on a machine you control.",
  "landing.run.cloudflare": "On Cloudflare (free plan)",
  "landing.run.cloudflareText":
    "Select the button. Cloudflare copies the project into your account, creates the app, its database and its storage, asks for one secret value (a long random string), and deploys.",
  "landing.run.guide": "Read the Cloudflare guide",
  "landing.run.docker": "Docker",
  "landing.run.dockerComment": "# Create deploy/docker/.env first: the Docker guide shows how.",
  "landing.run.dockerGuide": "Read the Docker guide",
  "landing.dashboard.title": "Manage it from the browser",
  "landing.dashboard.lead":
    "Create keys, choose where files are stored, and publish folders as Mounts (WebDAV addresses), all in the browser.",
  "landing.dashboard.credentialsAlt":
    "The Credentials page: API Keys with their access, scope, expiry and status",
  "landing.dashboard.storageAlt":
    "The Storage and Mounts page: a Durable Objects backend, an S3-compatible backend and their Mounts",
  "landing.connect.title": "Connect from any app that supports WebDAV",
  "landing.connect.lead":
    "In the Dashboard, open Credentials, create an API Key and use it as the password. The username can be anything. For example, with rclone:",
  "landing.connect.button": "See how to connect your device",
  "landing.footer.license":
    "Davloom is open source under the GNU Affero General Public License, version 3 only.",
  "landing.footer.docs": "Documentation",
  "landing.footer.source": "Source code",

  "notFound.title": "Page not found",
  "notFound.body":
    "This page does not exist, or it has moved. Check the address, or start again from the home page, the documentation or the API reference.",
  "notFound.home": "Back to the home page",

  "meta.title": "Davloom: your own WebDAV drive",
  "meta.description":
    "Davloom is an open-source WebDAV storage server with a web Dashboard. It runs free on Cloudflare Workers or self-hosted with Docker.",
} as const;
