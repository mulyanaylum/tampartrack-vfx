# TamparTrack — CGI / VFX Production Tracker

A self-contained CGI/VFX shot & asset production tracker inspired by **ftrack** and **Autodesk ShotGrid (Flow Production Tracking)**.

## Quick Start

1. **Online:** Open `index.html` or start the local server. Firebase Realtime Database is the primary store when available; the app mirrors changes to browser `localStorage` and, when served by `server.ps1`, `data/tracker-db.json`.
2. **Offline / Firebase unavailable:** The app loads from `data/tracker-db.json` when the local server is running, otherwise from browser `localStorage` or the bundled data. Changes are saved to the available local backups and can be exported/imported as JSON or CSV.
3. **Local server:** Double-click `Start Tracker.bat` (or run `powershell -ExecutionPolicy Bypass -File .\server.ps1`) to serve the app at `http://localhost:8765/`.
4. **First-time access:** Choose a role first. Artist and Guest users then enter the project code to open that project; Admin/Lead and Superuser roles authenticate and select a project. Artists can edit tasks but only Admin/Lead or Superuser can change assignees or add/delete tasks; Guests are read-only. Superuser has Admin/Lead access and is the only role that can delete projects.

Firebase Realtime Database access rules are managed in Firebase Console. This app does not authenticate users with Firebase, so configure database rules appropriately before shared deployment.
The Superuser password is checked client-side using a salted PBKDF2 verifier. This is a convenience gate, not a security boundary; browser code can be inspected or modified, so use server-side authentication to protect shared production data.
Version uploads use an upload-only Cloudflare Worker that accepts only MP4 videos up to 25 MB and only keys in the `<project-id>/versions/media_<id>` format. Configure the Worker with an R2 bucket binding named `MEDIA_BUCKET` for `tampartrack-media` and an `R2_PUBLIC_DOMAIN` variable set to the bucket's public HTTPS origin, then deploy [`cloudflare-worker/upload-only.js`](./cloudflare-worker/upload-only.js) to the existing Worker endpoint. DELETE is not supported; remove R2 media manually from the bucket. The app also blocks deletion of R2-backed versions/projects to avoid orphaning objects. The endpoint is unauthenticated, so configure Cloudflare rate limiting; CORS is not authentication. [`cloudflare-worker/disable-r2.js`](./cloudflare-worker/disable-r2.js) remains available as a fail-closed replacement. Keep R2 credentials out of browser code.

Admins/Leads can import shots from CSV using the `sequence`, `shotCode`, and optional shot metadata columns, plus per-step status columns such as `matchmoveStatus`, `lightingStatus`, and `compStatus`. Use **Download Shot CSV Template** from the Data menu for the complete current header list. CSV imports update shots matched by sequence and shot code in the active project and add missing shots and pipeline tasks.
Shot and asset creation is checked against existing pipeline tasks: matching shot codes are scoped to their sequence, assets to their project, and a repeated task name or pipeline step is rejected with an alert.
Admins/Leads can export the complete tracker to a formatted Google Sheets workbook with tabs for Tracker info, Projects, Shots, Tasks, Assets, Versions, Notes, and Team. This requires an HTTPS Firebase Hosting origin, the Google Sheets API enabled, and a Google OAuth Web Client ID with the app origin authorized. The user must authorize Google account `mulyan.tamparproduction@gmail.com`; the app verifies the selected account before creating the workbook. The OAuth client ID is public configuration; never put a client secret or password in the app. Embedded base64 media is omitted from the sheet to avoid oversized uploads, while media URLs and tracker metadata are exported.

## Included Features
- **Shots Production Grid**: Collapsible Sequence grouping, Cut In/Out & frame count math, inline Status pills, ShotGrid-style **Pipeline Step Matrix** (`MMV`, `LAY`, `ANM`, `FX`, `LGT`, `CMP`), Linked Assets, Bulk Actions, Batch Shot creation, and CSV export.
- **ftrack-style Slide-Over Inspector**: Click any Shot, Asset, or Task to inspect and edit details, upload custom thumbnails, manage pipeline tasks, review versions, and post frame-stamped notes.
- **Tasks Grid & Kanban Board**: Admin/Lead and Artists can edit task details and status, drag-and-drop tasks across statuses, and log hours inline. Only Admin/Lead or Superuser can change assignees or add/delete tasks.
- **Assets & Bidirectional Linking**: Track `Character`, `Prop`, `Environment`, `FX Rig`, and `Matte Painting` assets alongside `MOD`/`RIG`/`LKD` steps and see which shots use each asset.
- **Versions & Screening Room Dailies Player**: Scrub frame-by-frame (`←`/`→`, `Space`), upload local image/video playblasts or use the animated slate proxy, draw grease-pencil annotations directly onto frames, Approve/Retake in-player, and delete versions as Admin.
- **Schedule (Gantt) & Team Capacity**: Visualize task schedules against a today marker and inspect artist bid-hour workload.
