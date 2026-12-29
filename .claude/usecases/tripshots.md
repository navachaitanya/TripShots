# TripShots: use case

Trip photo and video sharing app. Files are stored in the owner's Google Drive.
Hosted under a subpath: `www.<domain>/TripShots/` (domain to be supplied later).

## Phase 1 (now)
- No user sign-in yet.
- Owner creates trip directories in Google Drive; the page lists them in a sidebar.
- Users choose a directory and upload photos and videos into it, with no app limit on
  how many. Storage comes from the owner's Google Drive.
- Users cannot delete anything once uploaded.
- Gallery to view photos and play videos, and cast them to a TV.
- Show who uploaded each file and when.
- Show upload progress for each file.
- Original quality: bytes and embedded metadata preserved, no edits or re-compression.
- Must work on iPhone (Safari, Chrome, Edge) and Android (Chrome, Firefox, Edge, Brave).
- Professional, neat look with good colours, not blue. TripShots loading animation.

## Phase 2 (later)
- Google sign-in.
- Roles: viewer (read), uploader (write), admin.
- Admin panel.

## Technical notes
- A Drive share link alone does not let a website upload. The server needs the owner's
  one-time Google authorization; credentials stay on the server.
- Large videos should use Drive resumable uploads.
- iOS may convert or strip data when picking from the photo library, before the page
  receives the file. Needs testing on a real device.

## Decisions (2026-12-28)
- Stack: Next.js (App Router), TypeScript, Tailwind. Look: forest green and warm sand.
- Hosting: owner's Oracle Cloud VM (Ubuntu), chaitanya.io/TripShots/, nginx reverse proxy, Let's Encrypt certificate.
- Access now: fully open, only a name is asked. Once everyone has uploaded, add a shared trip
  passcode, usable with or without Google sign-in, plus Cloudflare Turnstile or Google reCAPTCHA.
- Uploads pass through the app server in 8 MB chunks to a Drive resumable session, unchanged.
- Casting relies on media addresses being public. Adding a passcode or sign-in will need
  short-lived signed media links, because a TV cannot sign in.
- Setup and deployment steps: `deploy/SETUP.md`.
- Deployment: Docker Compose (`compose.yaml`), with `setup-deploy-run.sh` on the server for first setup and
  updates. GitHub Actions tests and can deploy. `compose.demo.yaml` runs with a simulated Drive.
- Folders: main folder > trip > one folder per person. Friends create their own or choose it in the sidebar (on the Upload tab a name there is the upload folder), or the owner
  creates them in Drive. Uploads only go into a person's folder. The gallery shows everyone, or one person.
- Access (built 2026-12-28, all off until the owner turns them on at /TripShots/admin): shared passcode, Google
  sign-in with roles (viewer, uploader, admin), Turnstile, and a switch that closes uploads. Superadmin is
  ADMIN_USERNAME and ADMIN_PASSWORD in .env.local; only the superadmin manages other admins. Signed links let TVs load files while the site is protected.
- Bulk download (2026-12-28): a folder, all folders or a selection as ZIP files of about 2 GB each, streamed from
  Drive without storing anything on the server. Files are stored unchanged inside.
- Views and reactions (2026-12-28): one view and one reaction (like, heart, celebrate, smile, laugh, wow) per browser,
  in social.json. The admin page shows who is viewing or uploading now.
- Who viewed and reacted (2026-12-28): a list per file, visible to everyone who can open the trips. Name = login name,
  else upload folder, else name on the shared link, else device and browser.
- Named links (2026-12-28): Share asks who it is for (optional) and adds ?via=<random id>. Admin > Shared links shows
  views, reactions, downloads, uploads and created folders of the browsers that opened it. The page removes via from the address.
- Personal passcodes (2026-12-28): made in Admin > Passcode, shown once, stored as an HMAC. They work when the passcode
  switch is on, with or without a shared passcode.
- Trips (2026-12-29): admins create and rename trips and folders at Admin > Trips. Deleting stays in Google Drive. An account
  that is linked to a renamed folder follows, unless another trip still has the old name.
- Details (2026-12-29): every number on the admin pages opens what is behind it (visitors, shared links, people, trips).
- Landing page (2026-12-29): the plain address shows it; any query (`?trip=`, `?view=gallery`) opens the photos, so shared
  links skip it. Photos in `src/landing` are from Wikimedia Commons (approved by the owner); their licences need the credits
  in `src/lib/landing-photos.ts` to stay on the page. To use own photos, replace the files and remove their credit.
  Polluru Dam, Polluru Waterfalls and Pushpa Bridge are drawings (`landing-scenes.tsx`) until the owner gives photos;
  Mothugudem Lake shows the road there. No free photos of these four were found.
- Size (2026-12-29): everything is in rem and compact, as the owner asked (smaller and crisp, not larger): the root is
  15 px on phones, 14 px on computers, 16 px from 2560 px and 19 px from 3520 px. The sidebar starts at 60rem and the
  gallery fits as many tiles as the screen allows. Gallery tiles load 480, 800 or 1280 px previews, depending on the screen.
- Google users and folders (2026-12-29): an admin can link a Google account to an existing folder name (all trips). It is then
  the preselected upload folder and the name shown.
- Folder access per Google user (2026-12-29): all folders, chosen ones (whole trips or single folders, plus the linked one) or
  none. The server enforces it for lists, counts, media, ZIP files, reactions and uploads; hidden folders answer 404. A folder
  that a limited person creates is added to their choice. Admins see everything. Signed TV links stay valid for 12 hours.
- Users page (2026-12-29): approve buttons, toggle buttons instead of drop-downs, a question before admin, block, removal and
  hiding all folders, and a message after every change. Trips can be collapsed in the sidebar and on the admin pages.
- Security check (2026-12-29): Turnstile runs on every sign-in (passcodes, Google, superadmin) when its switch is on. The switch
  needs one successful check in the admin panel first. Emptying TURNSTILE_SITE_KEY on the server turns it off.
- Zoom in the viewer (2026-12-28): scroll wheel, trackpad, pinch, double tap, buttons and + - 0 keys, up to 8x, drag to move.
  Works for videos too, with the browser's controls hidden while zoomed. From 1.8x a photo loads its original for detail.
- Downloads per folder (2026-12-28): the admin can turn downloads off for a trip or for one person's folder. The server refuses
  originals, ZIP files and sharing copies there. Viewing stays possible, so videos can still be saved by technical means.
- Sending files (2026-12-28): Share in the viewer and for a selection (up to 100) passes the files to other apps through the
  phone's share menu, as Optimized (2048 px, 1080p), Compressed (1280 px, 720p) or Original. In rounds, because Android
  accepts about 10 files at a time. Browsers without a share menu for files save them instead. Sharing a gallery sends a link.
- Database (2026-12-28): PostgreSQL 17 in its own container without network, reached over a Unix socket. Holds visitors,
  visits, views, reactions, links, uploads, downloads and created folders. Settings and logins stay in files in /data, so
  access control and photos do not depend on it. social.json is imported once.
- Sorting (2026-12-28): upload date, date taken (camera data, else name, else file date), date in the name, name, number,
  size, type, each in both directions, for a trip or one folder. Remembered on the device. The slideshow follows it.
- Updates (2026-12-28): setup-deploy-run.sh builds first, then waits up to 20 minutes until nobody uploads, downloads or
  plays a video (/api/status, only on the server). Pages retry for some seconds, uploads resume. --now skips the wait.
- Live page (2026-12-28): Admin > Live shows uploads with progress and speed, open photos and playing videos, downloads,
  video copies, the latest activity and free space. Uploads and downloads are measured on the server (in memory);
  what is open and how many files are left is reported by the page. Refreshed every 4 seconds.
- Formats (2026-12-28): the original plays when the browser can; otherwise ffmpeg makes an H.264 MP4 copy on demand,
  one at a time, kept in /data/videos up to 5 GB. Photos use Drive's previews, so HEIC and RAW show everywhere.
- Android's photo picker allows 100 files, replaces names with numbers and can remove the location. So on Android the
  main button opens the file browser. TripShots itself has no limit and never changes names, except -1, -2 when a
  different file in the same folder has the name. originalFilename in Drive keeps the original.
- Uploads are copied to IndexedDB first, so a locked phone or a reload does not break them. Files that the device
  closed before that can be chosen again and continue.
- Duplicates are found by SHA-256 within the folder. The visitor chooses skip, replace (renames the identical file,
  nothing is deleted) or keep both, for one or for all.
- Admin panel (2026-12-28): totals and uploads per person (counted in Drive, person = folder name), logins with
  device and last activity (kept in sessions.json, can be ended), users, passcode, Google sign-in.
