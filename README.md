# LibreChess

[Play now at librechs.vercel.app](https://librechs.vercel.app)

[![Deploy to Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fsillyjoshua%2Flibrechess&stores=%5B%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D)

A self-hosted chess board with matchmaking, private invitations, local two-player games and eight Stockfish opponents. Casual players need no account or subscription. All visitors play on the instance they open.

Use Coach below the board at any time to choose your reviewer. Select Play in the coach menu or on a finished review to challenge that coach with any of the eight Stockfish settings. Changing the reviewer during a game leaves the opponent, clock and difficulty unchanged. After a game, choose Levy Rozman, Hikaru Nakamura, Magnus Carlsen, Mittens or Evil Levy for a browser-only Stockfish review. These are unofficial fan modes. The three supplied character portraits are separate from the AGPL source code and remain the property of their respective owners. LibreChess supplies all commentary without participation or endorsement from the players. Select Evil Levy and then Mittens to trigger the laser Easter egg. Reduced motion skips straight to the transformed portrait. Local players can switch sides. Each coach uses the same 0–100 move quality estimate, independent of Elo. The engine searches 5,000 nodes per position. Centipawns map to a logistic estimate with a scale of 300. Each move scores 100 times exp(−6 × estimated loss), with full credit for the engine’s first choice. The score averages the selected side’s moves. Short games and shallow searches can give misleading scores.

## Vercel

Use the button above, sign in, and confirm the private Blob store during deployment. Use Hobby for personal, non-commercial hosting. The store connection supplies the server credentials automatically. If importing manually, connect a new private Blob store to Production and redeploy. Never use a public store because game records contain private seat keys.

The build copies browser assets to dist and uses a Node function for multiplayer. Rooms expire after one hour without a move. Private records are scheduled for deletion after one day. Multiplayer polls for changes, so moves can take a couple of seconds to appear. Choose longer time controls for internet games. [Free storage and function quotas](https://vercel.com/docs/vercel-blob/usage-and-pricing) limit online games. Local and computer modes use no room storage. Render and home servers keep Socket.IO and in-memory rooms.

## Run at home

Install Node.js 24 and run these commands in the extracted directory.

```sh
npm ci --omit=dev
npm start
```

Open http://localhost:3000 on that computer. For friends on the same network, open the site using the host's LAN address, for example http://192.168.1.42:3000, before creating an invitation. Allow TCP port 3000 on your private network if needed. A localhost link only works on the host itself. Set PORT to change the listening port.

For Docker, run these commands instead.

```sh
docker build -t librechess .
docker run -d --name librechess --restart unless-stopped -p 3000:3000 librechess
```

For internet play use Render or put a TLS reverse proxy such as Caddy in front of the home server. A domain pointing at your public address and inbound HTTPS connectivity are needed for public home hosting. A minimal Caddyfile for a host running both processes is below. Replace the example domain. Keep the app port private.

```
chess.example.org {
  reverse_proxy 127.0.0.1:3000
}
```

## Render

1. Push the extracted files to a Git repository with package.json and render.yaml at the root.
2. In the Render dashboard choose New → Blueprint and connect that repository. Review the free web service and deploy.
3. Open the service URL, choose Friend and share an invitation from that URL.

For manual Web Service setup select Node, Free, build command `npm ci --omit=dev` and start command `npm start`. Use Node 24. The server reads Render's PORT. Use one instance because rooms are held in memory.

[Render's free plan](https://render.com/docs/free) has usage limits and idle spin-down. A restart, spin-down or deployment clears all rooms. Hosting, bandwidth, electricity and domain costs depend on the host.

## Accounts and VVVIP

Guest play stays available. Use the account button to register a username and a 15–128 character password. Names are case-insensitive. Save your password as there is no email recovery. Sign in before creating or joining a game. Names and badges are recorded when a player takes a seat. Badge changes apply to new games. Sign out on shared devices. Sessions expire after 30 days, and changing your password signs out other devices.

In Account → Manage players → Badges, the owner can independently select Grandmaster (red), LibreMaster (mint green), Developer (blue), and VVVIP (gold). LIM stands for LibreMaster, a community title awarded by the server owner. VVVIP means Very, Very, Very Important Person. Clear a checkbox to remove that badge. Verify titles before granting them. The purple Owner badge is automatic and cannot be granted through this menu.

### Profile management and fair play

Staff can open a public profile and choose Manage player, or browse Account → Manage players. The list shows 50 login handles per page and supports username prefix search. The owner can select Staff role to assign Admin, Mod or Player. Badges such as Developer never grant staff permissions.

Owners and admins can edit profiles and badges and review reports. Moderators can only find players and apply or lift restrictions. Staff can restrict only lower-ranked accounts. Display names, avatars, bios, badges, Elo, game totals, recent results and linked rating snapshots can be corrected. The login handle and profile URL stay fixed. Changes to results affect only the selected player's profile.

Permanent bans and temporary bans revoke sessions and block sign-in. Online locks allow sign-in, Stockfish and local games while blocking invitations and matchmaking. Locks can last until lifted or expire automatically. Active online games are cancelled without Elo when the server processes a restriction. Vercel checks on the next room request. Use Lift restriction to end it early. These restrictions are account-based. Guest access and new registration remain available.

### Hosting accounts

Before opening registration, run `node owner.js YourName` on the host to create an owner with an unused name. The script writes an initial password file to the current user's home directory. Change the password in Account and delete that file. On Vercel use `vercel env pull .env.production.local --environment production` and `node --env-file=.env.production.local owner.js YourName cloud` on a trusted computer linked to the project. Remove the local environment file afterwards. Never publish the database, environment files, or initial passwords.

Vercel stores accounts in the connected private Blob store separately from temporary games. Home servers use SQLite in accounts.sqlite by default. Set ACCOUNT_DB to a persistent writable path. Back up the database privately. On free Render instances, local accounts can disappear when the filesystem resets. Use persistent storage for lasting accounts. Serve the site over HTTPS for internet sign-ins.

## Profiles and ratings

Select Account → My profile to edit your public bio, copy a profile link, or import public ratings from [Lichess](https://lichess.org/api) and [Chess.com](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it). Enter a username and choose Import. Refresh updates the snapshot and the × removes it. Ownership is unverified. Only the username is sent to the provider. No external passwords or tokens are needed. Select another player's name on the board or in your recent games to open their profile.

Every server has its own Elo pool. Players start at 1200. Choose Rated or Casual before creating a friend invitation. Rated games between distinct signed-in accounts use Elo with K = 32 across all time controls. The result shows the points gained or lost. Casual games leave Elo, win/draw/loss totals and recent results unchanged. Guest, same-account, local and computer games are always unrated. Imported ratings are displayed separately. Profiles show public win, draw and loss totals and the six most recent rated results. Existing games from before this feature are not backfilled.

### Fair-play reports

Use Report in the game panel during or after an online game while the room is still available. Choose a reason and optionally add details. Each player may submit once per game. The server saves a private snapshot of the moves up to submission, the game code, player handles or guest labels, time control and result so far. Reports remain available after rooms expire.

Owners and admins can access Account → Fair-play reports. Step through the replay, open the reported account's moderation panel, mark a report reviewed, dismiss it or reopen it. A report never bans anyone automatically. Guest seats have no account to ban.

The server records both players together in one versioned ratings record in SQLite or private Blob storage. This design suits small community servers. On Vercel, timeout results require a client to check the game before the room expires.

## Play

- Match pairs you with another waiting player on this server using the same time control and Casual or Rated setting. Colors are random. Sign in for rated matchmaking. Keep the search tab open. A disconnected ticket stops matching after 16 seconds without a heartbeat.
- Computer runs Stockfish 19 Lite in a browser worker. Bean, Moss, Kite, Nova, Flint, Onyx, Vega and Atlas use Stockfish's UCI_LimitStrength and UCI_Elo options with targets of 1320, 1450, 1600, 1850, 2100, 2450, 2800 and 3190 respectively. Device speed, depth and time caps affect actual strength. These targets are separate from player ratings. The single-threaded engine loads on demand. [Stockfish.js 19.0.2 source and build instructions](https://github.com/nmrugg/stockfish.js/tree/v19.0.2) and the GPLv3 license at /stockfish-license accompany the engine.

- Click a piece and its destination to see it slide. Dragging places it directly. Your device's reduced-motion setting disables sliding.
- Right-drag to draw a private arrow. On a touchscreen, tap the arrow beside the bottom clock and drag. Repeat the same arrow to remove it. Tap the arrow button again to return to play. A normal board click or Escape clears annotations.
- During a friend's or computer's turn, click or drag your piece to queue one premove. Red squares show the pending move. Cancel with Escape, the premove button, or a normal board click. The browser submits it when the opponent's move arrives if still legal. Premoves promote to a queen. Keep the tab active because connection and polling delays count against the clock.

Choose a clock and color, then create an invite. The first visitor to join takes the open seat. Keep the link private. Use separate browser profiles or devices for two players. Reopening the same room URL in the same browser restores your seat using local storage. Clocks keep running while disconnected. Unjoined rooms expire after an hour. Local games and computer games end on refresh.

Click two squares or drag. A clock such as 3 + 2 gives each player three minutes and adds two seconds per move. Repetition and fifty-move draws are automatic. A flag awards a win to the other player. This is for casual play without tournament adjudication or an anti-cheat service.

## Development and licensing

Run `npm ci` and `npm test`. The application and original illustrations are AGPL-3.0-or-later. See LICENSE. Keep the source download in Host a server up to date when modifying the site. The archive uses an explicit file list in archive.js. Never add private configuration or secrets. Dependencies retain their licenses, including chess.js (BSD-2-Clause) and DM Sans (OFL). Their notices are available at /chess-license and /font-license.

The GitHub workflow tests main and signs the source archive using GitHub artifact attestations. No signing key is needed.

For browser checks with the site running, install development dependencies with npm ci, then run npx playwright install chromium and node smoke.js.
