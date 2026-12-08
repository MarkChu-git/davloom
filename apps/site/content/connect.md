# Connect your device

A WebDAV client (any app that opens files over WebDAV, such as Finder or rclone) signs in with an API Key, never with the administrator's password.

## Create an API Key

1. In the Dashboard, open **Credentials** and create an API Key. Choose Read Only or Read / Write, and optionally an expiry, some Mounts (storage locations) or a folder.
2. Copy the key. Davloom shows the whole key once.

## Connect Davloom as a drive

Add `https://<your host>/dav/` to your client as a network drive (this is called mounting). The username can be anything; the password is the key.

| Client       | Steps                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------- |
| macOS Finder | Go, Connect to Server (⌘K), `https://<host>` or `https://<host>/dav/`                                               |
| Windows      | Map network drive, `https://<host>/dav/`                                                                            |
| rclone       | `rclone config create davloom webdav url=https://<host>/dav vendor=other user=davloom pass=$(rclone obscure <key>)` |
| Linux        | davfs2 or a file manager's "Connect to server" with `davs://<host>/dav/`                                            |

Finder also takes the bare address, `https://<your host>`: the root answers WebDAV's OPTIONS and PROPFIND with a redirect to `/dav/`, which Finder follows, while a browser opening it still gets the Dashboard. Other clients, rclone among them, need the `/dav/` address.

## Limit what a key can do

A key is Read Only or Read / Write, and may be limited to some Mounts or folders, so a client that syncs one folder never sees the rest. Revoke a key on **Credentials** and every client using it loses access within a minute.
