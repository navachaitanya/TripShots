# TripShots setup

## 1. Google Drive folders
Create one main folder, and inside it one folder per trip. Inside a trip, each person has a folder:

    TripShots              the main folder: use this link in step 2
      SileruTrip           a trip: shown in the sidebar
        Asha               a person: holds what Asha uploads

You can also create trips on the admin page, under **Trips**. Friends create their own folder on the upload page. You can also create folders in Google Drive; they appear within
about 20 seconds of reloading. You do **not** need to share any of them.

## 2. Google access (once, about 10 minutes)
A share link alone cannot accept uploads, so the app needs permission from your Google account.

1. Open https://console.cloud.google.com and create a project.
2. In **APIs & Services > Library**, enable **Google Drive API**.
3. In **Google Auth Platform** (OAuth consent screen), choose **External** and fill in the app name and your email.
   On the **Branding** page also enter the home page `https://YOUR-DOMAIN/TripShots/`, the privacy policy
   `https://YOUR-DOMAIN/TripShots/privacy` and your domain under **Authorized domains**. Google needs these before publishing.
4. Under **Audience**, choose **Publish app** so the status is **In production**.
   If it stays in *Testing*, Google ends the connection after 7 days and uploads stop.
5. Under **Clients**, create a client of type **Desktop app**.
6. Connect your Drive. Do this in **one** of these places:
   - **On your PC:** run `npm run drive:auth` in the project folder.
   - **Only on the server:** skip this now. `setup-deploy-run.sh` (step 5) asks the same questions there.

   It asks for the client ID, the client secret and the link of the folder from step 1, then shows an address.
   Open that address on any device and sign in with the Google account that owns the Drive. Google warns that the
   app is not verified. It is your own app: choose **Advanced**, then continue and allow Drive access.
   On another device the last page cannot be opened. That is normal: copy its whole address and paste it in the terminal.

Everything is saved in `.env.local`. To connect again later, empty the `GOOGLE_REFRESH_TOKEN` line and repeat this.

The permission covers your whole Drive, because the app must see folders you create yourself. The app only
serves photos and videos inside your trip folders. Keep `.env.local` private.

## 3. Try it on your PC
With Docker Desktop running, use the script for your terminal (`.bat`, `.ps1` or `.sh`):

| | Command Prompt | PowerShell | Git Bash, Linux |
|---|---|---|---|
| Start | `scripts\start.bat` | `scripts\start.ps1` | `bash scripts/start.sh` |
| Stop | `scripts\stop.bat` | `scripts\stop.ps1` | `bash scripts/stop.sh` |
| Rebuild and restart | `scripts\reload.bat` | `scripts\reload.ps1` | `bash scripts/reload.sh` |

- Real Google Drive: http://localhost:3100/TripShots/ (needs `.env.local` from step 2)
- Demo with a simulated Drive: add `demo`, for example `scripts\start.bat demo`, then open
  http://localhost:3101/TripShots/. Demo uploads disappear when it stops. `npm run test:smoke` tests it.
- If PowerShell blocks scripts: `powershell -ExecutionPolicy Bypass -File scripts\start.ps1`

For working on the code without Docker: `npm install`, `npm run dev`, http://localhost:3200/TripShots/

## 4. Put the code on GitHub
Use a private repository. `.gitignore` keeps `.env.local` out of it.

    git init -b main
    git add .
    git commit -m "TripShots"
    gh repo create TripShots --private --source . --push

## 5. Server (Ubuntu or Oracle Linux)
Install git and nginx. On Ubuntu also install Docker with the Compose plugin (https://docs.docker.com/engine/install/ubuntu/);
on Oracle Linux the script installs Docker itself.

    sudo apt install -y git nginx        # Ubuntu
    sudo dnf install -y git nginx        # Oracle Linux

If the repository is private, the server needs permission to read it. A read-only deploy key does that
(for a public repository, clone the `https://` address instead):

    ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""      # skip if this file already exists
    cat ~/.ssh/id_ed25519.pub                             # add in GitHub: repository Settings > Deploy keys

Then clone and run the script (replace GITHUB-USER and the domain name):

    git clone git@github.com:GITHUB-USER/TripShots.git ~/TripShots
    cd ~/TripShots
    bash setup-deploy-run.sh --domain www.domain-name.com

The first run installs Docker if it is missing, asks for the Google values from step 2, builds and starts
the container, and connects nginx. The app itself is only reachable from the server; visitors come through nginx.

**Every later update** is one command. It pulls, rebuilds and restarts, and puts the previous version back
if the new one does not start:

    bash setup-deploy-run.sh

## 6. HTTPS
Point the domain's DNS A record to the server first. Ports 80 and 443 must be open in the server firewall
and, on Oracle Cloud, in the security list:

    # Oracle Linux
    sudo firewall-cmd --permanent --add-service=http --add-service=https && sudo firewall-cmd --reload
    sudo dnf install -y oracle-epel-release-el$(rpm -E %rhel)
    sudo dnf install -y certbot python3-certbot-nginx
    sudo systemctl enable --now certbot-renew.timer

    # Ubuntu on Oracle Cloud, only if ports 80 and 443 are still blocked by the server
    sudo iptables -I INPUT 1 -p tcp -m multiport --dports 80,443 -j ACCEPT
    sudo netfilter-persistent save
    sudo apt install -y certbot python3-certbot-nginx

    # Both
    sudo certbot --nginx -d www.domain-name.com

If the domain already has an nginx site with HTTPS, skip certbot. The script then prints one `include` line to
add to that site. HTTPS is required for casting and for keeping phone screens on during uploads.

## 7. Automatic deployment (optional)
`.github/workflows/ci.yml` tests every pull request. `deploy.yml` tests every push to `main` and then runs
`setup-deploy-run.sh` on the server. Until `DEPLOY_HOST` is set, it only tests. Complete step 5 first.

1. Let your server user run Docker without a password (this gives it full control of the server), then sign in again:
   `sudo usermod -aG docker $USER`
2. On your PC, create a key used only for deploying: `ssh-keygen -t ed25519 -f tripshots-deploy -N ""`.
   Create it outside the project folder.
3. On the server, add the content of `tripshots-deploy.pub` to `~/.ssh/authorized_keys` as one line with this
   in front. The key can then do nothing except deploy:

       command="cd ~/TripShots && bash setup-deploy-run.sh",restrict ssh-ed25519 AAAA...

4. In GitHub, open **Settings > Secrets and variables > Actions** and add:

| Type | Name | Value |
|---|---|---|
| Secret | `DEPLOY_SSH_KEY` | content of the file `tripshots-deploy` |
| Variable | `DEPLOY_HOST` | server address |
| Variable | `DEPLOY_USER` | your user on the server |
| Variable | `DEPLOY_KNOWN_HOSTS` | output of `ssh-keyscan SERVER-ADDRESS` |
| Variable | `DEPLOY_PORT` | only if SSH does not use port 22 |
| Variable | `DEPLOY_PATH` | only if the clone is not in `~/TripShots` |

Anyone who can push to `main` can then change what runs on your server.

## 8. Passcode, Google sign-in and the admin page
The admin page is at `https://YOUR-DOMAIN/TripShots/admin`. You sign in as superadmin with `ADMIN_USERNAME`
and `ADMIN_PASSWORD` from `.env.local`. `setup-deploy-run.sh` fills them in on the server when they are empty; to see
them: `grep ^ADMIN_ .env.local`. On your PC, set both yourself. The password needs at least 12 characters: letters,
digits and dashes. After changing either one, run `./setup-deploy-run.sh`; this signs the superadmin out everywhere.

The sidebar has **Overview** (totals), **Live** (what happens right now), **Visitors**, **Shared links** (links made for
one person), **Trips** (create new ones), **Uploads** (per person), **Downloads** (on or off for each trip and folder), **Users** (Google accounts and their roles), **Logged in**
(devices, with sign-out), **Passcode** (shared and personal), **Google sign-in** and **Security check**. People with the role Admin can manage everything except other admins.

Everything is off at first, so anyone with the link can view and upload. Changes on the admin page apply at once:

| Switch | What it does |
|---|---|
| Uploads | Off: only admins can add files. The gallery stays available. |
| Downloads | Off for a trip or one folder: friends can view, but only admins can download or share the files. |
| Shared passcode | Everyone enters one passcode per device. Saving a new one signs everyone out. |
| Security check | Cloudflare Turnstile on every sign-in: passcodes, Google and the admin page. |
| Google sign-in | People use their Google account. You approve them and set their role. |

With both the passcode and Google sign-in on, either one lets people in.

**Google sign-in** needs a second OAuth client, because the first one only connects your Drive:

1. In Google Auth Platform, open **Clients > Create client** and choose **Web application**.
2. Under **Authorized redirect URIs** add exactly `https://YOUR-DOMAIN/TripShots/api/auth/google/callback`.
3. Put the values in `GOOGLE_WEB_CLIENT_ID` and `GOOGLE_WEB_CLIENT_SECRET` in `.env.local` on the server.
   `SITE_URL` must be `https://YOUR-DOMAIN`; `setup-deploy-run.sh --domain YOUR-DOMAIN` fills it in.
4. Run `./setup-deploy-run.sh`, then turn the switch on.

Under **Users** you can add friends by their Google address before that. Open **Their own folder** for someone who has already
uploaded and pick it: after signing in they appear under that name and their uploads go there. **Folders they can open** is
all, only chosen trips and folders, or none. This applies to Google accounts. Someone who also has a passcode could sign in
with that instead and see everything, so turn the passcode off if folders must stay private.

**Security check:** in the Cloudflare dashboard, open **Turnstile**, add a widget for your domain (mode Managed), put its keys in
`TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`, and run `./setup-deploy-run.sh`. On the admin page, open **Security check**.
The switch unlocks after the check succeeded there once, so wrong keys cannot lock you out. While the site is open to
everyone, friends have no sign-in and see no check; the admin sign-in always has it. If you ever cannot get past it, empty
`TURNSTILE_SITE_KEY` in `.env.local` and run `./setup-deploy-run.sh`, which turns it off.

Settings, the list of logins and playable copies of videos (up to 5 GB) are kept in the Docker volume `tripshots_data`.
Deleting that volume resets them, which opens the site again.

## 9. Database
Visitors, views, reactions, shared links, uploads and downloads are in a small PostgreSQL container (`db`), in the Docker
volume `tripshots_db`. It starts together with the app and needs no settings or password, because it has no network: only
the app reaches it. If it stops, photos and uploads still work, and only views and reactions pause.

    docker compose exec db psql -U tripshots                                   # look inside, \q to leave
    docker compose exec -T db pg_dump -U tripshots tripshots > ~/tripshots-backup.sql   # make a backup

The first start imports what earlier versions kept in `social.json`. That file stays as it was.

## Updates without interrupting anyone
`setup-deploy-run.sh` builds the new version first and then waits, at most 20 minutes, until nobody uploads, downloads or
plays a video. The admin page shows the same under **Live**. The restart takes a few seconds. Open pages try again by
themselves, and uploads continue where they stopped. `--now` skips the wait.

## If something is wrong
- App log: `docker compose logs --tail 50 app`, run in the project folder.
- "The Google Drive connection has expired": empty the `GOOGLE_REFRESH_TOKEN` line in
  `.env.local` on the server and run `bash setup-deploy-run.sh`. It asks you to sign in again.
- Forgot the admin username or password: change `ADMIN_USERNAME` or `ADMIN_PASSWORD` in `.env.local` and run `./setup-deploy-run.sh`.
- To stop all access at once: `bash scripts/stop.sh`.
- Port 3100 already in use: put `export TRIPSHOTS_PORT=3110` in `~/.bashrc`, then run the setup script with `--domain` again.
