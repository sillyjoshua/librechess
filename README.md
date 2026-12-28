# LibreChess

[Play now at librechs.vercel.app](https://librechs.vercel.app)

[![Deploy to Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fsillyjoshua%2Flibrechess&stores=%5B%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D)

A self-hosted chess board with private invitations, local two-player games and a basic computer opponent. Players need no account, downloads, or subscription. All visitors play on the instance they open.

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

## Play

- Click a piece and its destination to see it slide. Dragging places it directly. Your device's reduced-motion setting disables sliding.
- Right-drag to draw a private arrow. On a touchscreen, tap the arrow beside the bottom clock and drag. Repeat the same arrow to remove it. Tap the arrow button again to return to play. A normal board click or Escape clears annotations.
- During a friend's or computer's turn, click or drag your piece to queue one premove. Red squares show the pending move. Cancel with Escape, the premove button, or a normal board click. The browser submits it when the opponent's move arrives if still legal. Premoves promote to a queen. Keep the tab active because connection and polling delays count against the clock.

Choose a clock and color, then create an invite. The first visitor to join takes the open seat. Keep the link private. Use separate browser profiles or devices for two players. Reopening the same room URL in the same browser restores your seat using local storage. Clocks keep running while disconnected. Unjoined rooms expire after an hour. Local games and computer games end on refresh.

Click two squares or drag. A clock such as 3 + 2 gives each player three minutes and adds two seconds per move. Repetition and fifty-move draws are automatic. A flag awards a win to the other player. This is for casual play. There are no accounts, tournament adjudication, persistent ratings or anti-cheat service.

## Development and licensing

Run `npm ci` and `npm test`. The application and original illustrations are AGPL-3.0-or-later. See LICENSE. Keep the source download in Host a server up to date when modifying the site. The archive uses an explicit file list in archive.js. Never add private configuration or secrets. Dependencies retain their licenses, including chess.js (BSD-2-Clause) and DM Sans (OFL). Their notices are available at /chess-license and /font-license.

The GitHub workflow tests main and signs the source archive using GitHub artifact attestations. No signing key is needed.

For browser checks with the site running, install development dependencies with npm ci, then run npx playwright install chromium and node smoke.js.
