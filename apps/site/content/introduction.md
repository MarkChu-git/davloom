# Introduction

Davloom is an open-source file storage server that you run yourself, with a web Dashboard to manage it. It speaks WebDAV, the standard that lets Finder, Windows Explorer and other apps open files on a server as if they were on a network drive. It runs for free on Cloudflare Workers (Cloudflare's hosting platform), with no payment method, or self-hosted with Docker on Bun, SQLite and any S3-compatible storage such as RustFS. Connect it from Finder, Windows Explorer, rclone (a command-line file tool) or any other WebDAV client, and manage it from the browser.

## What you get

- **Opens like a network drive (WebDAV Class 1 and 2).** Every RFC 4918 method, LOCK and UNLOCK included, so macOS Finder, Windows Explorer, rclone and other clients open it read-write. It passes every suite of litmus, the standard WebDAV compliance test.
- **A separate API Key for each app.** Each key is Read Only or Read / Write, may expire, and may be limited to some Mounts (explained in the next point) or folders. The administrator's password never works over WebDAV.
- **Choose where files are stored.** A backend is a place that stores files: Cloudflare Durable Objects (Cloudflare's built-in storage, the free default), Cloudflare R2, or S3-compatible storage. A Mount publishes a backend, or a folder in one, as a WebDAV address, `/dav/<mount>/`.
- **Rules proven correct.** The rules that decide an outcome without I/O (namespace operations, conditional requests, byte ranges, permissions and key scopes, names) are written in Bend 2, a language that supports mathematical proof, and proven. The code that runs is compiled from the code that was proven.
- **A web Dashboard to manage it.** English and Simplified Chinese, light and dark mode, from a phone to a wide screen. Two-step verification and passkeys for sign-in, and a fresh check of your password, authenticator code or passkey before anything that deletes data.

## How it fits together

One app serves WebDAV at `/dav/*` and the Dashboard's API at `/api/*`. The Dashboard is a prerendered web app served from the same address. The WebDAV engine takes a Web standard `Request` and returns a `Response`, and reaches storage, the database and identity only through Ports (interfaces that describe what it needs). Each runtime brings its own Adapters (the code that fulfils those Ports): D1 and Durable Objects on Workers, SQLite and S3 on Bun. [Architecture](/docs/architecture) walks through the parts.

## Where to go next

1. [Setup guide](/docs/quickstart): deploy your own copy (an instance) and create the owner account.
2. [Connect your device](/docs/connect): create an API Key and open Davloom as a drive.
3. [Deploy on Cloudflare](/docs/deployment/cloudflare) or [Docker](/docs/deployment/docker): the deployment in detail, with its limits.
