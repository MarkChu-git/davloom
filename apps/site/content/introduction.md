# Introduction

Davloom is an open-source WebDAV storage server with a web Dashboard. It runs for free on Cloudflare Workers, with no payment method, or self-hosted with Docker on Bun, SQLite and any S3-compatible storage such as RustFS. Mount it in Finder, Windows Explorer, rclone or any other WebDAV client, and manage it from the browser.

## What you get

- **WebDAV Class 1 and 2.** Every RFC 4918 method, LOCK and UNLOCK included, so macOS Finder, Windows Explorer, rclone and other clients mount it read-write. It passes every litmus suite.
- **API Keys for clients.** Each key is Read Only or Read / Write, may expire, and may be limited to some Mounts or folders. The administrator's password never works over WebDAV.
- **Storage backends.** Cloudflare Durable Objects (the free default), Cloudflare R2, and S3-compatible storage. A Mount publishes a backend, or a folder in one, at `/dav/<mount>/`.
- **Proven decisions.** The rules that decide an outcome without I/O (namespace operations, conditional requests, byte ranges, permissions and key scopes, names) are written in Bend 2 and proven. The code that runs is compiled from the code that was proven.
- **A careful Dashboard.** English and Simplified Chinese, light and dark mode, from a phone to a wide screen. Two-step verification and passkeys for sign-in, and a fresh check of your password, authenticator code or passkey before anything that destroys data.

## How it fits together

One app serves WebDAV at `/dav/*` and the Dashboard's API at `/api/*`. The Dashboard is a prerendered web app served from the same address. The WebDAV engine takes a Web standard `Request` and returns a `Response`, and reaches storage, the database and identity only through Ports. Each runtime brings its own Adapters: D1 and Durable Objects on Workers, SQLite and S3 on Bun. [Architecture](/docs/architecture) walks through the parts.

## Where to go next

1. [Quickstart](/docs/quickstart): deploy an instance and create the owner account.
2. [Connect a client](/docs/connect): create an API Key and mount Davloom.
3. [Cloudflare Workers Free](/docs/deployment/cloudflare) or [Docker](/docs/deployment/docker): the deployment in detail, with its limits.
