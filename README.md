# SURAKACCHA

**A highway warning prototype for fog, sudden stops and road impacts**
Winter Hacks · WeMakeDevs × AWS

**[Launch the guided demo](https://abhishek221601-spec.github.io/SURAKACCHA/?live&host)** · **[Open the highway simulator](https://abhishek221601-spec.github.io/SURAKACCHA/)**

Select **Start simulation** and **Play demo**. The public GitHub Pages version runs in one browser tab. It requires no installation or account. For two phones or the private-course GPS pilot, use the server setup below.

Imagine a car stopping in fog beyond the next visible stretch of road. What could the vehicle behind learn from the phone in that car? SURAKACCHA lets two equipped vehicles share motion updates through an internet-connected server. The following phone can show a possible stop ahead, sound a warning and vibrate on supported devices.

**Try the 20-second simulation first.** It runs on one computer without AWS, GPS or a moving vehicle. The GPS pilot is for a permitted private course with passenger observers. The prototype cannot control a vehicle, identify an unequipped car or guarantee a warning.

[Quick start](#quick-start) · [AWS architecture](#where-aws-fits) · [One-page diagram](submission/SURAKACCHA-one-chart.pdf) · [Test guide](#testing-and-evaluation) · [AI disclosure](AI_USAGE.md)

## What the vehicles can share

| Situation | What SURAKACCHA does | What to watch for |
| --- | --- | --- |
| Fog or low visibility | The simulator compares selected visibility with estimated stopping distance. The paired demo shows how a message can reach the following screen even when the lead vehicle is hard to see. | Reduce visibility under **Setup**. The advisory changes without changing either car’s actual speed. |
| Sudden stop or rapid slowing | The Leader phone shares GPS updates. The server checks for a speed drop, compatible headings and a nearby Chaser. | A qualifying event within 200 m can trigger a visual warning, sound and vibration. The system cannot read the brake pedal. |
| Stopped traffic ahead | The standalone simulator confirms a stop and calculates time to hazard for traffic behind it in the same direction. | Compare **Sudden stop**, **Opposite carriageway** and **Toll plaza** to see when warnings are suppressed. |
| Possible pothole or rough road | A phone can flag a jolt for review. Participants confirm while parked. The host groups nearby reports and prepares an inspection request. | Five distinct invitations and browser IDs within 200 m and five minutes produce a draft. A jolt does not prove a pothole or crash. No email is sent. |

## Quick start

For local development or phone pairing, follow the steps below. To reproduce the static site, run `npm run build:pages` after installing dependencies. Publish the contents of `.amplify/pages` to the root of the separate `gh-pages` branch. Changes on `main` require a new Pages build and publish.

Install Git and Node.js 22.12 or later. Run these commands from a terminal.

```sh
git clone https://github.com/abhishek221601-spec/SURAKACCHA.git
cd SURAKACCHA
npm ci
npm run dev
```

Open the local address printed by Vite. If it uses the default port, these links open the two main experiences.

1. **[Computer dashboard](http://localhost:5173/?live&host)** — Select **Start simulation**, then **Play demo**. Watch the Leader stop and the Chaser slow. The second half simulates five road-impact votes and opens an email preview. Choose **Replay** to repeat.
2. **[Highway simulator](http://localhost:5173/)** — Choose **Sudden stop** and press **Start**. Inspect the warning timeline, adjust visibility and try **All-clear**. The highway is 3 km long and advances in 100 ms steps.

To present a production build locally, run `npm run build` followed by `npm start`. Open [the host screen on port 5175](http://127.0.0.1:5175/?live&host). Keep the server running.

### Connect two phones

Open the dashboard through an HTTPS address reachable by both phones. A localhost QR code points back to the scanning device. Follow the [connection guide](PAIR_DEMO.md) for network setup and [paired session guide](LIVE_DRIVE.md) for GPS permissions.

1. Choose **Start simulation** for a parked rehearsal or **Connect phone GPS** for the controlled pilot. Give each participant their own private invitation.
2. Join as **Leader** and **Chaser**. Check both indicators and test sound on the Chaser. A connected phone can still be waiting for a usable GPS fix.
3. Choose Road, Wide, Overhead or Map. **Vehicle route** illustrates relative spacing. **Street map** can center on your own device with permission. It does not plot the other phone’s coordinates.
4. End the session after the demo. If a phone disconnects, use **Replace offline phone** for a fresh invitation.

## How communication works

The phones communicate through a server over the internet. They do not require a Bluetooth link. In GPS mode each phone sends position, speed, heading, accuracy and time approximately once a second. The server returns a shared session view with estimated straight-line distance and warning state. Stale readings pause alerts. A speed estimated from changing positions is for display only.

The paired GPS detector and the simulator use different rules. The paired detector checks the Leader’s speed change directly. It never waits for a group vote to issue a stop warning.

- **Simulated incidents** need two distinct reports within 30 seconds or a continuous stop lasting 20 seconds. Exclusion zones suppress stops. Three qualifying vehicles passing at 40 km/h or faster clear an incident early. Otherwise it expires 120 seconds after confirmation.
- **Time to hazard** is distance in metres divided by speed in metres per second, with a minimum denominator of 0.1. Red means at most 8 seconds, amber means above 8 through 20 seconds, and green means above 20 seconds. These cutoffs are illustrative.
- **Fog advisory** uses manually selected visibility, a 1.5-second reaction time and a friction coefficient of 0.5 on level ground. These are assumptions, advisory only, not a legal speed limit. The app does not measure fog. See the [model](src/core/safeSpeed.ts) and [fog guidance in the UK Highway Code](https://www.gov.uk/guidance/the-highway-code/driving-in-adverse-weather-conditions-226-to-237).

## Where AWS fits

The default demo runs on a computer with in-memory sessions. The repository contains two independent AWS backend implementations and an optional archive template. Deployment to an AWS account has not been verified.

![SURAKACCHA system diagram showing the computer host, optional AWS backends and separate warning paths](submission/SURAKACCHA-one-chart.png)

| AWS service | Role in this project | Implementation |
| --- | --- | --- |
| AWS Amplify Gen 2 and Amplify Hosting | Build the Vite frontend from GitHub and generate the client configuration. | [Build settings](amplify.yml) and [backend](amplify/backend.ts) |
| AWS AppSync and Amazon DynamoDB | Amplify Data exposes GraphQL operations for simulated Vehicle and HazardReport records. The browser saves and reloads the current run. | [Schema](amplify/data/resource.ts) and [store](src/store/amplifyStore.ts) |
| AWS Lambda for simulation | The calculateAlerts query passes a snapshot to a stateless function using the shared TypeScript rules. The UI separates server calculation time from query round-trip time. | [Handler](amplify/functions/calculate-alerts/handler.ts) |
| AWS SAM, Amazon API Gateway and AWS Lambda | An alternative to the computer server for paired sessions. POST /api/live calls the same session logic as the local server. | [SAM template](infra/live.yaml) and [handler](server/liveLambda.ts) |
| DynamoDB and AWS IAM | Temporary session records use version checks and TTL. The live function can read and write items in its session table. | [Room logic](server/live.ts) and [permissions](infra/live.yaml) |
| Amazon S3 | Optional private, encrypted archive for consented speed-study exports without coordinates. Upload is manual, with a seven-day expiration rule. | [Archive template](infra/telemetry-storage.json) |

**Future options** include Amazon Bedrock for English and Hindi summaries of confirmed reports and Amazon SES for delivery to an approved authority inbox. Neither is integrated. Current alerts use deterministic rules and the email preview is generated from a template.

### Enable AWS independently

| Setting | Effect |
| --- | --- |
| Leave both settings unset | Run the local simulator and computer-hosted sessions. |
| `VITE_STORE=cloud` | Use the [Amplify sandbox or branch deployment](AWS.md) and generated `amplify_outputs.json`. Poll every 2.5 seconds while running. Failed calls fall back to local calculation. |
| `VITE_LIVE_URL` | Set the deployed [paired HTTP API](LIVE_DRIVE.md) URL for the host and phones. Deploying Amplify alone does not create this endpoint. |

AWS requests and storage may incur charges. The simulator uses a seven-day public demo API key for synthetic data only. Keep secrets out of client settings. Replace demo authorization before wider deployment and clean up unused AWS resources after the event.

## Testing and evaluation

```sh
npm test
npm run build
npm run build:live
npm run scorecard -- --seed 207
```

Vitest covers the core rules, scenarios, session handling, map spacing, reporting and Lambda handler. The scorecard regenerates local Markdown and JSON under `results/`. It compares trust rules with a single-stop baseline and measures local latency for 100, 500 and 1,000 simulated vehicles. Reusing a seed repeats the inputs. Timing varies by device. See [scorecard instructions](GUIDE.md#reproduce-the-scorecard) before opting into paid cloud traffic.

## Privacy and limitations

GPS mode shares precise readings with the session server. Treat invitation links as private. Sessions expire after 15 minutes. DynamoDB cleanup can occur later. Map tile requests reveal the displayed area to the tile provider. The optional nearby-road lookup sends rounded coordinates to Overpass. Keep recordings, real locations and generated credentials out of Git.

GPS can lag, lose accuracy or confuse nearby roads. It cannot establish lane membership. Browser IDs cannot verify five independent people. Use a passenger observer and keep drivers focused on the course. Scripted outcomes do not establish real-world accident prevention or warning reliability.

## Project guide

- [Simulator controls, file guide and dependencies](GUIDE.md)
- [Amplify setup, costs and deployment](AWS.md)
- [Two-phone simulation](PAIR_DEMO.md) and [controlled GPS pilot](LIVE_DRIVE.md)
- [Private speed study](LIVE_TELEMETRY.md)
- [Submission diagrams](submission/README.md) and [editable architecture](submission/SURAKACCHA-one-chart.drawio)
