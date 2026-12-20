# SURAKACCHA · Highway Simulator

A simulated highway for Winter Hacks (WeMakeDevs × AWS).

The app starts in memory mode. See [AWS.md](AWS.md) for the Amplify Gen 2 sandbox, DynamoDB checkpoints, Lambda alerts, latency script, and branch deployment.

## Run locally

Use Node.js 22.12 or later. Run these commands from the project folder.

```sh
npm ci
npm test
npm run dev
```

Open the local URL printed by Vite. `npm run build` checks the TypeScript and creates the production site in `dist/`.

## Reproduce the scorecard

Run this from the project folder. Enter a device model and a short network description. Leave out names, hostnames, IP addresses, and locations. Omitting those two options leaves fill-in fields in both reports.

```sh
npm test
npm run scorecard -- --seed 207 --device "device model" --network "offline or connection type"
```

Open `results/scorecard.md` for the tables and `results/scorecard.json` for the inputs and measurements from individual trials. The command regenerates both files with one UTC timestamp. Reuse the seed to reproduce simulation inputs and outcomes. Computation and network timings vary with the execution. Generated reports are Git-ignored.

The scenario runner jitters the scripted event times by whole simulation ticks and randomizes vehicle positions, gaps, and moving speeds. The moving truck keeps its intentionally lower speed. The single-report case ends before a second distinct report or the sustained-stop threshold. The sudden-stop case runs long enough to check expiry, and the fog case checks the advisor alongside alerts.

Optional cloud timing uses the deployed demo endpoint in `amplify_outputs.json`. AppSync and Lambda can incur charges. Review pricing first and add `--cloud` to the command only when you intend to send traffic. The script sends at most 15 sequential queries, writes zero DynamoDB rows, and stops on the first error. [AppSync pricing](https://aws.amazon.com/appsync/pricing/) · [Lambda pricing](https://aws.amazon.com/lambda/pricing/)

## Demo

For two equipped cars on a private course, open **Live drive**. [Live session setup and AWS deployment](LIVE_DRIVE.md)

The live Lambda uses `@aws-sdk/client-dynamodb` to read and conditionally update one temporary session per pair.

`qrcode.react` generates the two phone links locally. Open `?live&connect` on the laptop, scan the first code on the lead phone, then scan the lead phone's invitation on the following phone.

For a controlled private course, see [the two-phone speed recording guide](LIVE_TELEMETRY.md). It covers post-run comparison and optional private AWS storage.

For one simulated run shared across two phones, use **Pair devices** and follow [the two-phone demo guide](PAIR_DEMO.md). It covers a private Wi-Fi rehearsal and using separate internet connections.

Choose **Sudden stop** and press **Start**. Watch the pending marker become confirmed and the following cars show a distance and time to hazard. Try changing visibility, then choose **All-clear** to see the marker disappear after three qualifying passes.

| Scenario | Expected result |
| --- | --- |
| Sudden stop | Two distinct reports confirm the stop at 1.2 s. The initial alerts are red for Car A and amber for Car B. |
| Slow truck | The truck continues at 22 km/h and produces no hazard. |
| Opposite carriageway | A downbound stop confirms at 21 s. Upbound vehicles receive zero alerts. |
| Toll plaza | A stop in the highlighted exclusion zone produces zero alerts. |
| Single report | One reporter and their repeat leave the hazard pending. A second reporter confirms it at 6 s. The tests also replay the scenario without that second reporter and confirm at 21 s. |
| All-clear | Three distinct same-direction vehicles pass at 72 km/h. The marker and any remaining alerts clear. |

Use **Full screen** to expand the game view. **Driver** shows a perspective view facing along the selected car's direction. Adjust **View range** and **Camera tilt** below the road, choose **Follow** for a closer top-down view, or choose **Route** for the full 3 km simulation with zoom, a map-center slider, and selectable vehicle markers. Select a car on the road, in the dropdown, or in the live vehicle list to change its speed, brake, or start it moving again. Set the direction and speed before adding a vehicle. Amber and red warning tones have distinct patterns. Use **Test feedback** to try sound and vibration, which depends on the device and browser. Reset and scenario changes retain your visibility and feedback settings.

**Map** opens an interactive OpenStreetMap street map centered on a demo area in New Delhi. Drag to pan, use the zoom buttons or touch gestures, and use **Reset map** to return to the demo area. **Use my location** asks for browser permission and centers the street map on your device. The app keeps the location marker in memory while the view is open. Map tile requests identify the displayed area to the tile provider.

The interactive street map uses Leaflet and loads tiles when opened. The OpenStreetMap public tile service is intended for lightweight interactive use. To configure another tile service before starting Vite or building, set `VITE_STREET_TILES_URL` and `VITE_STREET_TILES_ATTRIBUTION` together. [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/)

Use **Chase** for a wider third-person view and **Car paint** to color individual cars. The language selector switches between English and Hindi, including spoken alerts when the browser has a matching voice. **Road layout** lets you change lanes in each direction. **Match nearby road** makes a one-time request using your permission and sends rounded coordinates to OpenStreetMap Overpass. Only lane counts are applied to the simulated view. Geolocation can require HTTPS and can be blocked in embedded browsers. Use the manual controls if the location is imprecise or lane tags are missing or ambiguous.

For a demo, press **Start** with **Sudden stop** selected to see the stop, confirmation, and first warnings appear under **Demo**. Choose **All-clear** and start again to log the qualifying passes and clearance. The timeline retains these events after traffic passes, until the scenario is reset.

The inspector groups vehicle controls and paint under **Controls**, the live vehicle list under **Traffic**, and fog, road layout, and alert preferences under **Setup**.

Press **Space** to start or pause when focus is outside an interactive control. In the inspector, use the arrow keys to switch between tabs. On narrow screens, **Inspector** jumps directly to the active tab. Resetting or selecting a scenario preserves your camera and inspector selection.

## Files and dependencies

| File | Purpose |
| --- | --- |
| `package.json` | Defines dependencies and the dev, test, and build commands. |
| `package-lock.json` | Records exact installed versions for repeatable installs with `npm ci`. |
| `tsconfig.json` | Enables strict checking for the app and test TypeScript. |
| `.gitignore` | Excludes installs, build output, environment files, and Amplify generated outputs. |
| `index.html` | Hosts the React root and loads the TypeScript entry point. |
| `README.md` | Explains setup, the demo scenarios, and the model’s assumptions. |
| `AI_USAGE.md` | Records where AI contributed and what remains for human review. |
| `src/main.tsx` | Mounts React into the HTML page. |
| `src/core/types.ts` | Defines the shapes of vehicles, reports, alerts, and hazard locations. |
| `src/core/config.ts` | Holds the illustrative alert thresholds, trust settings, and advisor defaults. |
| `src/core/alerts.ts` | Calculates distance, time and severity for vehicles approaching a confirmed hazard. |
| `src/core/trust.ts` | Advances hazard status from reports, stop duration, qualifying passes, and expiry. |
| `src/core/safeSpeed.ts` | Solves the stopping-distance equation and converts its result to km/h. |
| `src/core/core.test.ts` | Tests the pure rules, including thresholds, expiry, and both directions. |
| `src/sim/simulator.ts` | Advances vehicle positions and incidents in 100 ms steps and returns each vehicle’s nearest alert. |
| `src/sim/scenarios.ts` | Defines the six presets, their timed actions, and the expected outcomes shown in the app. |
| `src/sim/simulator.test.ts` | Replays each scenario using the simulation clock and checks road-end wrapping. |
| `src/store/store.ts` | Defines the asynchronous storage interface and a map-backed implementation. |
| `src/store/session.ts` | Routes ticks and user actions through the store in order. |
| `src/store/store.test.ts` | Checks storage upserts, report retention, and ordered simulation updates. |
| `src/ui/App.tsx` | Renders the controls, live readings, advisor, and English alert text. It also tries Hindi speech. |
| `src/ui/RoadCanvas.tsx` | Draws the highway, moving vehicle icons, exclusion zone, and hazard markers. |
| `src/ui/style.css` | Styles the controls and makes the dashboard adapt to narrower screens. |

| Direct dependency | Why it’s here |
| --- | --- |
| `react` | Builds the interactive dashboard from components. |
| `react-dom` | Mounts React in the browser. |
| `@types/react` | Gives TypeScript the React type definitions. |
| `@types/react-dom` | Gives TypeScript the React DOM type definitions. |
| `typescript` | Checks application and test types. |
| `vite` | Serves the local app and bundles production files. |
| `vitest` | Runs unit and scenario tests. |
| `leaflet` | Provides street map panning, zoom, scale, and attribution. |
| `@types/leaflet` | Gives TypeScript the Leaflet type definitions. |
| `qrcode.react` | Generates phone invitations locally. |
| `aws-amplify` | Connects the simulator to Amplify Data. |
| `@aws-sdk/client-dynamodb` | Reads and writes temporary live sessions. |
| `@aws-amplify/backend` | Defines Gen 2 backend resources. |
| `@aws-amplify/backend-cli` | Runs the sandbox and branch deployment. |
| `aws-cdk-lib` | Supplies AWS infrastructure constructs for Amplify. |
| `constructs` | Provides the common infrastructure resource model. |
| `@types/node` | Types server APIs and scripts. |
| `esbuild` | Bundles the server, Lambda and measurement scripts. |

## Assumptions

- Positions increase upbound and decrease downbound. Vehicles wrap at the end of the 3 km road. The simulation has no collision or lane-change model, so passing through a marker is intentional.
- Scripted reports refer to the exact position and direction of a stop. Their timestamps use the simulation clock. A stop is zero speed and the 120 s expiry starts at confirmation. An incident stays cleared or expired for the rest of that run. Passes count after confirmation and each vehicle ID counts once.
- The 8 s and 20 s cutoffs are illustrative values to review against road-safety research. UK Highway Code Rule 126 gives stopping-distance context. Its guidance and this simulation’s alert tiers have different purposes. [UK Highway Code, rules 125–126](https://www.gov.uk/guidance/the-highway-code/general-rules-techniques-and-advice-for-all-drivers-and-riders-103-to-158#rule126)
- The advisor uses a 1.5 s reaction time and 0.5 friction coefficient on a flat road, with stopping distance equal to selected visibility. These are assumptions, advisory only, not a legal speed limit.
- Hindi speech depends on the browser exposing a `hi-IN` voice. The display supports English and Hindi. The calculation timer measures alert computation only, and very fast calculations can display 0.000 ms because of browser timer resolution.
- In memory mode, data lives in the browser for a single run. In cloud mode, the browser saves regular DynamoDB checkpoints and uses sampled Lambda alerts.
