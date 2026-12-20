# Two-phone SURAKACCHA demo

Park both cars, then put one phone in each car. The simulation supplies every position, speed and report. Tap controls with the cars parked.

## Try it on one private Wi-Fi

From the project root on the Windows laptop:

```powershell
npm ci
npm run dev -- --host 0.0.0.0 --port 5175 --strictPort
```

Open the **Network** URL Vite prints on the lead phone. Use that URL instead of the laptop's loopback URL when creating a link for another device. Close the server after filming.

1. On the lead phone, choose **Pair devices**, then **Create demo room**.
2. Copy the **Follower link** and open it on the second phone. Keep the lead page open and wait for **Follower connected**.
3. On the following phone, tap **Enable warning sound**. If your browser exposes vibration, you can turn that on too.
4. On the lead phone, tap **Simulate sudden brake**. That action changes one server-owned simulation. Two scripted reporters confirm the stop and the shared run displays a warning on the follower phone.
5. Show the warning on the follower phone and then the retained last warning. Tap **Reset** on the lead phone to replay with the same invite.

## Use separate internet connections

For a temporary demo link, run `npm run build` and `npm start` from the project root. In a second terminal, run `cloudflared tunnel --url http://127.0.0.1:5175` with the official Cloudflare tool installed. Open the resulting HTTPS URL on the lead phone and create the follower link there. Keep both processes running while filming. Anyone with the public URL can open the demo, so share it only with your demo participants. [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

### Host a longer-lived demo

Deploy the project as a **single Node.js web service** on a public HTTPS URL. For example, a Render Web Service uses these settings:

| Setting | Value |
| --- | --- |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Runtime | Node.js 22 LTS |
| Environment variable | `HOST=0.0.0.0` |
| Instance count | One |

The server uses the host's `PORT` variable. Open the deployed HTTPS URL on the lead phone and repeat the steps above. The invite will use that same HTTPS host, so the follower can join over its own internet connection. Use a Node web service capable of running the pairing API. The existing static Amplify Hosting build serves the Vite frontend. [Render web service setup](https://render.com/docs/web-services) · [AWS Elastic Beanstalk Node.js platform](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/create_deploy_nodejs.container.html)

Rooms are temporary, expire after 30 minutes, and clear when the server restarts. The link grants access to the follower view and the lead control token stays in its own tab. Create the room again after restarting the server or losing the lead tab.
