# File Vault

Upload files of any type into MongoDB, then list and download them again — plus
shared text/code pads that sync live between everyone who has the page open.

Files are stored with **GridFS**, so nothing is capped at MongoDB's 16 MB
document limit — uploads are streamed into the database chunk by chunk and
streamed back out on download, never buffered whole in memory.

## Pages

| URL      | What it does                                                              |
| -------- | ------------------------------------------------------------------------- |
| `/`      | Upload page — drag & drop or browse, multiple files, per-file progress bars |
| `/files` | Library — every stored file, with search, sorting, paging, download, delete |
| `/text`     | Shared text & code — pads up to 100,000 lines, updating live for every viewer |
| `/payloads` | Enterprise Payload Hub & Sub-Pads for ERP / API test scenarios                |
| `/packages` | 1-Click Offline Node Package Installer & node_modules.zip bundler for Cloud PC|

## Setup

```bash
npm install
cp .env.example .env      # PowerShell: Copy-Item .env.example .env
npm start
```

Then open <http://localhost:3000>.

## Configuration (`.env`)

| Variable                | Default                     | Meaning                                     |
| ----------------------- | --------------------------- | ------------------------------------------- |
| `MONGODB_URI`           | `mongodb://127.0.0.1:27017` | Connection string — local or Atlas          |
| `DB_NAME`               | `file_vault`                | Database holding the files                  |
| `GRIDFS_BUCKET`         | `uploads`                   | Creates `<bucket>.files` and `<bucket>.chunks` |
| `PORT`                  | `3000`                      | HTTP port                                   |
| `MAX_FILE_SIZE_MB`      | `100`                       | Largest single file accepted                |
| `MAX_FILES_PER_REQUEST` | `25`                        | Files accepted per upload request           |
| `PADS_COLLECTION`       | `pads`                      | Collection holding the shared text pads     |
| `MAX_PAD_LINES`         | `100000`                    | Line limit per pad                          |
| `MAX_PAD_CHARS`         | `20000000`                  | Character backstop per pad                  |
| `STORAGE_QUOTA_MB`      | `0`                         | Denominator for the nav storage bar; 0 measures the disk |

For MongoDB Atlas, use the `mongodb+srv://…` string from *Connect → Drivers*.
If the password contains `@ : / ? # [ ] %` it must be percent-encoded, and the
Atlas cluster's **Network Access** list has to include your IP.

## API

| Method   | Route                       | Purpose                                                     |
| -------- | --------------------------- | ----------------------------------------------------------- |
| `POST`   | `/api/files/upload`         | `multipart/form-data`, field `files` — accepts several files |
| `GET`    | `/api/files`                | List — `?page`, `?limit`, `?search`, `?sort=name\|size\|date`, `?dir=asc\|desc` |
| `GET`    | `/api/files/stats`          | Total file count and bytes stored                            |
| `GET`    | `/api/files/:id/download`   | Download the original bytes; `?inline=1` renders in-browser  |
| `DELETE` | `/api/files/:id`            | Remove a file and its chunks                                 |
| `GET`    | `/api/config`               | Limits the UI displays                                       |
| `GET`    | `/api/pads`                 | Pad list without bodies — `?page`, `?limit`, `?search`, `?sort=title\|lines\|date` |
| `POST`   | `/api/pads`                 | Create a pad — `{ title, text }`                             |
| `GET`    | `/api/pads/:id`             | One pad including its full text and `version`                |
| `PUT`    | `/api/pads/:id`             | Replace text and/or title — `{ text, title, version }`       |
| `GET`    | `/api/pads/:id/download`    | Pad as `text/plain`; `?inline=1` renders in-browser           |
| `DELETE` | `/api/pads/:id`             | Remove a pad                                                 |
| `GET`    | `/api/pads/stats`           | Pad count, total lines, and the configured line limit         |
| `GET`    | `/api/storage`              | Capacity and occupied bytes behind the nav bar meter          |
| `GET`    | `/api/packages/search`      | Search npm registry packages (`?q=...&limit=10`)              |
| `GET`    | `/api/packages/presets`     | Pre-configured popular stacks (Express, Mongo, React, etc.)   |
| `POST`   | `/api/packages/build`       | Start 1-click `node_modules.zip` build worker                |
| `GET`    | `/api/packages/builds/:id/stream` | Server-Sent Events (SSE) live build console stream     |
| `GET`    | `/api/packages/bundles`     | List saved package bundles with search, sorting, and paging   |
| `GET`    | `/api/packages/bundles/:id/download` | 1-Click download `node_modules.zip` archive           |
| `DELETE` | `/api/packages/bundles/:id` | Remove a bundle and its stored GridFS file                    |
| `GET`    | `/api/packages/pack`        | Download standalone `.tgz` tarball (`?package=name@ver`)      |
| `GET`    | `/api/packages/zscaler-guide` | Corporate Zscaler SSL & proxy troubleshooting cheatsheet     |
| `GET`    | `/api/packages/stats`       | Aggregate bundle counts, compressed and raw storage stats    |

An upload returns both lists, so one bad file never sinks the batch:

```json
{
  "uploaded": [{ "id": "…", "name": "report.pdf", "size": 20481, "contentType": "application/pdf" }],
  "failed":   [{ "name": "huge.iso", "error": "Larger than the 100 MB limit." }]
}
```

## Shared text & code

`/text` holds pads — named blocks of text or code, capped at
`MAX_PAD_LINES` (100,000) lines each. Everyone with a pad open sees edits as
they are typed, and the URL carries the pad id (`/text#<id>`), so sharing the
link from the address bar drops someone straight into the same pad.

How the sync works:

- Realtime runs over a **WebSocket on the same HTTP port** (path `/ws`), so
  wherever the site is reachable — localhost, LAN, or a tunnel — realtime works
  too, with no second port to forward.
- A keystroke is sent as one **replaced range** (`{start, removed, inserted}`)
  tagged with the pad `version` it was built on, so typing costs a few bytes
  instead of the whole document.
- The server applies an edit only if that version is still current. Two people
  typing into the same spot at once is therefore **last-write-wins**: the second
  edit is refused, and that client is resynced from the server copy and told
  its change was replaced. There is no OT/CRDT merging.
- If a WebSocket cannot be opened — a proxy that blocks upgrades — the page
  falls back to polling `GET`/`PUT /api/pads/:id` every 1.5s and keeps retrying
  the socket in the background. The status pill shows which mode is live.
- The line limit is enforced on the server for both paths, so it holds no matter
  what a client sends: an over-limit edit is refused and `PUT` returns `413`.
- An open pad is held in memory and written back to MongoDB on a debounce
  (700 ms, and at least every 5s while someone keeps typing).

## Storage bar

The middle of the nav bar carries a meter reading `occupied / capacity`, with the
vault's own share drawn in the accent colour and the rest of the disk behind it in
grey. Hovering gives the full breakdown: bytes per files and pads, and free space.

Where the capacity number comes from depends on what the database will admit,
in this order:

| Basis | When | Denominator |
| ----- | ---- | ----------- |
| `quota` | `STORAGE_QUOTA_MB` is set | That figure |
| `filesystem` | `dbStats` reports `fsTotalSize` (self-hosted) | The disk behind MongoDB |
| `unknown` | Neither | None — the bar is dropped and only bytes stored are shown |

**Atlas needs the quota set.** Atlas withholds `fsTotalSize`/`fsUsedSize` on shared
tiers, so without `STORAGE_QUOTA_MB` the meter has no ceiling to draw and falls back
to a plain byte count. Set it to your tier's limit — M0 is 512, M2 is 2048, M5 is 5120.

The meter refreshes every 20 seconds while the tab is visible, and immediately after
an upload or a delete.

## Packages (1-Click Offline node_modules for Cloud PC)

`/packages` provides a 1-click package bundler specifically designed for restricted corporate environments (like Cloud PCs, Citrix, or Azure Virtual Desktops) where corporate proxies like **Zscaler** block `npm install` or intercept SSL with self-signed root certificates.

Features:
- **1-Click Popular Stacks**: Pre-configured Express REST API, MongoDB Full Stack, Vite+React, Testing, Web Scraping, and Dev utility bundles.
- **npm Registry Search & Basket**: Live autocomplete and multi-package builder.
- **`package.json` Dropzone**: Drag and drop any project's `package.json` to auto-parse dependencies.
- **1-Click Cloud PC PowerShell / Bash Command**: One-line command that downloads and unzips `node_modules` directly into the project folder. Once unzipped, Node.js runs 100% offline with zero Zscaler interference.
- **Single Package `.tgz` Pack**: Instant download of standalone offline `.tgz` tarballs.
- **Zscaler Survival Guide**: Built-in interactive cheatsheet for configuring `strict-ssl`, proxy ports, and Windows corporate root certificates.

## Layout

```
server.js              Express app, startup, shutdown
src/config.js          Reads .env
src/db.js              Mongo connection, GridFS bucket, indexes
src/http.js            Content-Disposition + async-route helpers
src/pads.js            Pad limits, line counting, range edits
src/realtime.js        WebSocket hub: rooms, versioning, debounced saves
src/routes/files.js    Upload / list / download / delete
src/routes/pads.js     Pad CRUD, download, polling fallback
src/routes/packages.js 1-Click offline node_modules bundler & npm search
src/routes/storage.js  Capacity + occupied bytes for the nav meter
public/                index.html (upload), files.html (library), text.html (pads)
```

## Notes

- Original filename, MIME type and upload time are kept in each file's GridFS
  `metadata`; downloads replay the stored content type.
- Non-ASCII filenames survive the round trip in both directions (UTF-8 parsing
  on upload, RFC 5987 `Content-Disposition` on download).
- Any path components a browser sends are stripped from the stored name.
- Downloads set `X-Content-Type-Options: nosniff` so a stored HTML or SVG file
  cannot be sniffed into executing against your origin.
- Pads are plain text, never executed or rendered as HTML; the page puts them in
  a `<textarea>` and the download is served `text/plain` with `nosniff`.
- There is **no authentication** — anyone who can reach the port can upload,
  download and delete, and can read and edit every pad. That matters more once
  the port is tunnelled: the link is the only thing standing between a stranger
  and your files. Put it behind auth before exposing it beyond localhost.
