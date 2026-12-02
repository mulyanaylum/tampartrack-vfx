# TamparTrack — CGI / VFX Production Tracker

A self-contained CGI/VFX shot & asset production tracker inspired by **ftrack** and **Autodesk ShotGrid (Flow Production Tracking)**.

## Quick Start

1. **Online:** Open `index.html` or start the local server. Firebase Realtime Database is the primary store when available; the app mirrors changes to browser `localStorage` and, when served by `server.ps1`, `data/tracker-db.json`.
2. **Offline / Firebase unavailable:** The app loads from `data/tracker-db.json` when the local server is running, otherwise from browser `localStorage` or the bundled data. Changes are saved to the available local backups and can be exported/imported as JSON or CSV.
3. **Local server:** Double-click `Start Tracker.bat` (or run `powershell -ExecutionPolicy Bypass -File .\server.ps1`) to serve the app at `http://localhost:8765/`.
4. **First-time access:** Choose a role first. Artist and Guest users then enter the project code to open that project; Admin/Lead and Superuser roles authenticate and select a project. Superuser has Admin/Lead access and is the only role that can delete projects.

Firebase Realtime Database access rules are managed in Firebase Console. This app does not authenticate users with Firebase, so configure database rules appropriately before shared deployment.
The Superuser password is checked client-side using a salted PBKDF2 verifier. This is a convenience gate, not a security boundary; browser code can be inspected or modified, so use server-side authentication to protect shared production data.
Newly uploaded version images and videos are stored in Firebase Cloud Storage and can be accessed by other devices when Storage rules allow access. Enable Firebase Storage and configure appropriate read/write rules in Firebase Console before uploading. The app's local role selector is not Firebase authentication, so do not use unrestricted Storage rules for sensitive projects. Previously published videos stored only in IndexedDB remain local to the original browser; re-publish those files to make them available through Firebase Storage.

## Included Features
- **Shots Production Grid**: Collapsible Sequence grouping, Cut In/Out & frame count math, inline Status pills, ShotGrid-style **Pipeline Step Matrix** (`MMV`, `LAY`, `ANM`, `FX`, `LGT`, `CMP`), Linked Assets, Bulk Actions, Batch Shot creation, and CSV export.
- **ftrack-style Slide-Over Inspector**: Click any Shot, Asset, or Task to inspect and edit details, upload custom thumbnails, manage pipeline tasks, review versions, and post frame-stamped notes.
- **Tasks Grid & Kanban Board**: Drag-and-drop tasks across pipeline statuses, filter by artist/department, and log hours inline.
- **Assets & Bidirectional Linking**: Track `Character`, `Prop`, `Environment`, `FX Rig`, and `Matte Painting` assets alongside `MOD`/`RIG`/`LKD` steps and see which shots use each asset.
- **Versions & Screening Room Dailies Player**: Scrub frame-by-frame (`←`/`→`, `Space`), upload local image/video playblasts or use the animated slate proxy, draw grease-pencil annotations directly onto frames, Approve/Retake in-player, and delete versions as Admin.
- **Schedule (Gantt) & Team Capacity**: Visualize task schedules against a today marker and inspect artist bid-hour workload.
