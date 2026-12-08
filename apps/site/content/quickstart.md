# Setup guide

Davloom runs in one of two ways: on Cloudflare's free plan (Cloudflare Workers), with no server of your own, or in Docker on a machine you control. Both give you the same Dashboard (the web app that manages Davloom) and the same WebDAV address.

## Cloudflare Workers, with the button

1. Select **Deploy to Cloudflare** on the [Davloom repository](https://github.com/MarkChu-git/davloom). Cloudflare copies the repository into your GitHub or GitLab account and creates the Worker (the app itself), its D1 database and its Durable Objects (its storage) on your account.
2. Give it the secret `DAVLOOM_SECRET`: at least 32 random bytes, for example from `openssl rand -base64 48`.
3. Let it deploy.

[What the button does](/docs/deployment/cloudflare#deploy-with-the-button) lists each step, and how to add your own domain afterwards.

## Docker

```bash
git clone https://github.com/MarkChu-git/davloom.git && cd davloom
# Create deploy/docker/.env first: the Docker guide shows how.
docker compose -f deploy/docker/compose.yaml up -d
```

Davloom then answers on `http://localhost:3000`, with RustFS (a storage server for your files) beside it. The image is built from the repository. [Docker](/docs/deployment/docker) covers the `.env` file, other S3-compatible stores and running behind HTTPS.

## Cloudflare Workers, by hand

With Bun and Wrangler (Cloudflare's command-line tool) from a clone of the repository: create the D1 database, apply the migrations, deploy and set the secret. [Deploy on Cloudflare](/docs/deployment/cloudflare#deploy-by-hand) lists the commands and the Free plan's limits.

## Create the owner account

Whichever way you deployed, open the Dashboard right away and create your account. The first account becomes the owner, and registration closes for everyone once it exists.

Next, [connect your device](/docs/connect).
