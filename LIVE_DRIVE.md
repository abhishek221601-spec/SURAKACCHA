# Live drive on a controlled course

## Present the demo while parked

Open `/?live&host`, select **Start simulation**, and optionally pair the two phones before pressing **Play demo**. This resets the simulated traffic and report. The host and phones follow the server clock, so the displays may differ briefly while polling.

| Elapsed | What to show |
| --- | --- |
| 0–4 seconds | Both cars cruise. Point out their speed and gap. |
| 4–10 seconds | The Leader stops. The Chaser receives the simulated warning and slows down. |
| 12–20 seconds | A separate road-impact example adds five synthetic confirmations. Only the host sees the draft. |

Use **Replay** to run the sequence again or **Exit demo** to cancel during playback. No GPS, physical motion, or email delivery is involved. The scripted outcome does not measure real braking performance or alert latency.

## Road impacts and camera views

In **Start simulation**, select **Vehicles** on the host to show 2–10 cars including the Leader and Chaser. Choose **Two-way** for opposing traffic or **One-way** for parallel traffic. The extra cars share a selectable speed of 54, 72, 90 or 108 km/h. Choose your settings before **Play demo**. Replay retains them.

Extra vehicles appear on the simulated road and vehicle route only. They loop through the adjacent lanes, do not create reports or phone slots and cannot trigger the Leader warning. Phone displays update on the next poll. Live GPS never adds simulated traffic.

Choose **Road**, **Wide**, **Overhead** or **Map** under the paired highway. Each screen can choose independently. Map shows relative spacing on an illustrative route. Street map loads external tiles and offers optional centering on your own device.

In **Start simulation**, the computer operator can press **Simulate one driver confirmation** five times. The fifth simulated vote creates a clearly labelled email preview. **Reset traffic** starts the demonstration over.

In **Connect phone GPS**, expand **Invite three more drivers** on the computer. Give one additional link to each of three participants. The Leader and Chaser already have the reporting option. All five phones must join the same computer session. Enable the motion sensor while parked. The app looks for two acceleration samples of at least 12 m/s² separated by 10–250 ms, with a recent GPS fix, reported accuracy of 20 m or better and speed of at least 2 m/s. These are experimental filters. Handling a phone can also trigger detection.

Confirm a detected jolt only after parking, or have a passenger check it. Each confirmation shares the detected fix, time and a random browser ID. Five distinct invitation slots and browser IDs within 200 m of the first report and five minutes are required. Browser IDs can be reset and cannot establish human identity. The computer gets a preview with approximate coordinates, time and count. External mail is disabled. The preview stays with the temporary session. [Device motion acceleration](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/acceleration)

`src/pair/impact.ts` defines the sensor filter. `src/ui/Impact.tsx` handles phone consent, confirmations, invites and the preview. `server/impact.ts` checks the reporting window and builds the draft. `server/impact.test.ts` exercises the filter and confirmation rules.

## Computer and two phones

Open `?live&host` on the computer through the public HTTPS site so the QR codes point to the internet address. Keep the computer awake with the Node server and HTTPS tunnel running. Choose **Start simulation** for a parked demo or **Connect phone GPS** for the controlled course. Each phone scans its own code or opens its own private link. Refreshing a screen loses its session key. Start a fresh session if needed.

Both phone indicators change to **Connected** when the server receives their updates. In simulation, choose **Simulate sudden stop** on the computer to trigger the follower warning, then **Reset traffic** to replay. The road is schematic. In GPS mode the computer sees the estimated distance, speeds and fix quality. The server receives coordinates from both phones. The animated cars represent assigned roles and do not establish actual lane or order.

`src/ui/Station.tsx` provides the computer controls and GPS display. `src/ui/station.css` handles the responsive layout. Both phones and the computer use `src/ui/PairRoad.tsx` for the same perspective view. `src/ui/gpsRoad.ts` formats GPS speeds and fits the cars into the drawing. Read the GPS gap for straight-line distance. The display keeps both cars visible even at very small or large separations. While awaiting GPS, the cars stay still and unavailable values appear as dashes.

Use two consenting participants and passenger observers. Set both Android phones to automatic time, allow precise location in Chrome and keep the pages visible. A mounted phone can lose GPS, internet or browser updates. Drivers should ignore this experimental display and follow the course operator's instructions.

1. While parked, open the HTTPS site with `?live` on the lead phone. Tap **Share GPS & create invite**. Send the one-use invitation privately.
2. Open that invitation on the following phone and tap **Join, share GPS & enable alerts**. Use **Test sound & vibration** while parked. A refresh loses the in-memory key. Create a fresh session to reconnect.
3. Both passengers can see two ground speeds and estimated straight-line separation. A dash indicates missing measurements. The following phone can sound and vibrate for a detected rapid slowdown or possible stop. Use simulated tests for abrupt stops. Avoid staging emergency maneuvers.
4. Once parked, tap **End session**. If offline, the server expires access after the 15-minute session lifetime. A new pair needs a new link.

## Measurement limits

If paired phones show dashes, check the GPS accuracy label under each speed. Enable precise location in Android and Chrome on the affected phone and tap **Retry GPS**. The dashboard can show direct distance with missing speed. It accepts positions with reported accuracy up to 100 m for display and labels older readings for up to 15 seconds. The ≈ symbol indicates a speed estimated from movement exceeding the two fixes’ combined accuracy over 2–10 seconds. These estimates never trigger alerts.

Each phone sends its latest position, horizontal accuracy, heading, speed and fix time approximately once a second. Alerts require a maximum fix age of 3.5 seconds, inter-phone skew up to 1.5 seconds and horizontal accuracy estimates up to 20 m per phone. Even valid samples can produce a large distance error when moving. [W3C Geolocation](https://www.w3.org/TR/geolocation/)

The pilot flags a drop of at least 2 m/s at 1.5 m/s² or more over 0.4–3 seconds. A subsequent speed of 1 m/s or less can mark a possible stop. The follower needs a speed of at least 2 m/s and a heading toward the lead. Both headings must be within about 20 degrees of the bearing, using the lead's last moving direction at a stop. Alerts require separation above the combined accuracy estimates and within 200 m, inclusive. The radius is a private-course test setting. The Chaser requests sound and vibration on supported devices. Test both while parked. No exact warning distance or delivery time is guaranteed. Parallel roads, curves, missing headings, stale speed and GPS jumps can cause false or missed events. A GPS speed change cannot establish brake use or lane identity. [NHTSA driver assistance](https://www.nhtsa.gov/vehicle-safety/driver-assistance-technologies)

## Backend

- `src/ui/LiveDrive.tsx` manages the invitation, permission, GPS, network and follower feedback. `src/ui/live.css` styles the phone dashboard.
- `server/live.ts` validates samples and calculates the combined view. `server/live.test.ts` covers synthetic paired sessions and alert suppression.
- `server/liveLambda.ts` runs the same handler with conditional DynamoDB writes. `infra/live.yaml` defines the HTTP API, Lambda, IAM permissions and DynamoDB table.
- `npm test` exercises the logic. `npm run build` followed by `npm start` serves the web app and in-memory backend on port 5175. Use [HTTPS hosting](PAIR_DEMO.md#use-separate-internet-connections) for phones.

The temporary server keeps the latest fixes in memory. AWS stores the latest session state including coordinates and access keys in DynamoDB. Ending a connected session clears the fixes. Abandoned records become inaccessible at expiry and DynamoDB TTL deletion may take days. Keep access to the table restricted. [DynamoDB TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html)

## Optional AWS pilot

AWS requests, storage and build artifacts can cost money. This is a small private pilot with a public session creation route, one-use invites and per-role random keys. Production needs authenticated enrollment, abuse controls, retention review, measured network performance and independent vehicle-safety validation.

From the repository root, sign in and check the selected account. Set the origin to the exact HTTPS frontend origin without a trailing slash. The deployment creates a Lambda execution role and uses an S3 deployment bucket. [AWS CLI sign-in](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html) · [SAM deploy](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-deploy.html)

```powershell
aws login --profile surakaccha-test --region ap-south-1
aws sts get-caller-identity --profile surakaccha-test --region ap-south-1
npm run build:live
sam validate --lint --template-file infra/live.yaml --region ap-south-1
$webOrigin = Read-Host 'HTTPS frontend origin'
sam deploy --template-file infra/live.yaml --stack-name surakaccha-live --region ap-south-1 --profile surakaccha-test --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides "WebOrigin=$webOrigin"
```

Find **LiveUrl** in CloudFormation stack outputs. Set `VITE_LIVE_URL` to that full URL in the frontend build environment, rebuild and serve the site. Without that setting the browser uses the same host's Node backend. A changed tunnel origin requires updating WebOrigin. After testing, delete the dedicated stack and review any remaining SAM deployment artifacts in S3.
