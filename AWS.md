# Rukaa Aage on Amplify Gen 2

Run these commands from the project root. Use Node.js 22 LTS, an AWS account and region you intend to use, and a local AWS profile with the permissions described in the [Gen 2 IAM policy guide](https://docs.amplify.aws/react/reference/iam-policy/). Keep AWS credentials in your normal AWS profile or SSO setup.

## Stage 1 · Create a sandbox

The project already contains the backend scaffold. AWS's generic command for adding Gen 2 to an existing app is `npm create amplify@latest`. Skip that command in this repository because its starter schema would need to be replaced. [Manual installation](https://docs.amplify.aws/react/start/manual-installation/)

```sh
npm ci
npx tsc -p amplify/tsconfig.json
aws sts get-caller-identity
npx ampx sandbox
```

1. `npm ci` installs the project and local Amplify CLI from the lockfile.
2. `npx tsc -p amplify/tsconfig.json` checks the TypeScript backend without deploying it.
3. `aws sts get-caller-identity` confirms which AWS account and identity the default profile uses. For another profile, add `--profile YOUR_PROFILE` to that command and to `npx ampx sandbox`.
4. `npx ampx sandbox` creates a personal cloud backend and watches backend files for changes. It writes `amplify_outputs.json` in the project root. That generated file contains the demo API key and is Git-ignored. [Personal cloud sandbox](https://docs.amplify.aws/react/deploy-and-host/sandbox-environments/setup/) · [Gen 2 CLI commands](https://docs.amplify.aws/react/reference/cli-commands/)

In the same AWS account and region, open **CloudFormation → Stacks** and find your sandbox and its Data nested stack. In the nested stack's **Resources** tab find the two DynamoDB tables. Follow their physical IDs to **DynamoDB → Tables** and confirm both tables are **Active**. The physical names can include generated suffixes. Tables can be empty until the simulator writes a checkpoint.

The model uses Amplify's default `id` identifier. Amplify manages a record field called `updatedAt`, so the table stores the vehicle's numeric simulation timestamp as `simulationUpdatedAt`. The store maps that field back to the existing TypeScript `Vehicle.updatedAt`. `HazardReport.reportedAt` keeps its original name.

The API key is public and expires after seven days. Anyone with access to the demo browser bundle can use the allowed API operations. Use anonymous simulated data only, and replace the key with authenticated, scoped access before real use. [Public API key access](https://docs.amplify.aws/react/build-a-backend/data/customize-authz/public-data-access/)

Suggested commit: `feat: scaffold Amplify Gen 2 data models`

## Stage 2 · Calculate alerts in Lambda

Run `npm test -- amplify/functions/calculate-alerts/handler.test.ts` and `npx tsc -p amplify/tsconfig.json`. The tests call the handler directly with plain TypeScript events. AWS credentials are unnecessary.

The `calculateAlerts` AppSync custom query takes one required string containing the simulated vehicles, hazard reports, clock, and incident history as JSON. It returns typed alerts and `calculationMs`. The handler reuses the same confirmation, expiry, exclusion and alert rules as the simulator. History such as the start of a stop, its confirmation time, and distinct qualifying passers comes from the 100 ms simulator. A Lambda that receives snapshots every 2.5 seconds cannot observe those events between requests on its own. Client history is acceptable for this anonymous demo. [Add custom queries and mutations](https://docs.amplify.aws/react/build-a-backend/data/custom-business-logic/)

After the sandbox updates, find **calculate-alerts** under **Lambda → Functions**. In **AppSync → your sandbox API → Schema**, look for `Query.calculateAlerts` and its resolver. The first invocation should create a Lambda log group in CloudWatch if logging is available. Calculation time measures the rule evaluation in Lambda, after input validation, and excludes cold start and network time.

If you edit shared runtime code outside the `amplify/` folder, restart the sandbox watcher to force a new Lambda bundle. Check the Gen 2 CLI command reference for the current watcher behavior. [Gen 2 CLI commands](https://docs.amplify.aws/react/reference/cli-commands/)

For a future server-owned implementation, pass a run identifier and query an index set up for that run. Pass table names to Lambda as environment configuration and give only its execution role read access to the two tables and any queried indexes. `GetItem` and `Query` are enough if the access pattern uses keys and indexes. Add `Scan` only when needed. Record and validate stop and pass history on the server as well. This demo Lambda needs zero DynamoDB permissions. [Grant access to DynamoDB tables in Gen 2](https://docs.amplify.aws/react/build-a-backend/functions/grant-access-to-other-resources/)

Suggested commit: `feat: calculate alerts in an Amplify Lambda`

## Stage 3 · Save snapshots to DynamoDB

Run `npm test -- src/store`. `AmplifyStore` implements the same five methods as `InMemoryStore`. It uses generated Amplify Data methods, handles pagination, and adds a random run prefix to table IDs. The prefix isolates normal demo runs in the app. Anyone with the API key can still access all demo records.

Run the app in cloud mode using stage 4, then open **DynamoDB → Explore items**. Both tables should show simulated IDs starting with a run prefix after the **Sudden stop** preset has run for a few seconds. Reports older than 30 seconds of simulation time are deleted at a subsequent checkpoint. Hazard expiry still comes from the 120-second trust rule. Old run rows can remain when a run is reset or closed. They are removed with the disposable stack.

Gen 2 documents access to the underlying DynamoDB table through CDK overrides, and DynamoDB supports TTL at the table level. The Gen 2 `a.model()` API has no documented TTL option. This project uses explicit deletion because its simulation-clock milliseconds are different from the Unix epoch seconds TTL expects, and TTL cleanup may take days. [Generated resource overrides](https://docs.amplify.aws/react/build-a-backend/data/override-resources/) · [DynamoDB TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html)

Suggested commit: `feat: add the Amplify Data store adapter`

## Stage 4 · Turn on cloud mode

Open a second terminal with the sandbox running and `amplify_outputs.json` in the root. Set the build-time Vite switch before starting the server.

PowerShell:

```powershell
$env:VITE_STORE = 'cloud'
npm run dev
```

Bash:

```bash
VITE_STORE=cloud npm run dev
```

To return to local mode, stop Vite, set `VITE_STORE` to `memory` or unset it, and start Vite again. An unset switch uses memory mode. The generated outputs are bundled only as browser configuration for the public demo key and are never Git-tracked.

Press **Start** to begin polling. The browser advances vehicles locally so animation stays smooth, persists a checkpoint to DynamoDB, reads back that run's vehicles and reports, then sends them to Lambda through AppSync. Polls are scheduled every 2.5 seconds while running and skip overlapping work. **Pause** stops scheduling more calls. The display shows the sample time, Lambda calculation time, and query round-trip separately. Round-trip time includes the network and AppSync but excludes checkpoint storage. A failed poll or one that takes over five seconds switches the UI to **Offline mode** with local alerts. A successful response restores cloud mode.

Run `npm test` and `npm run build` to verify the local path. With valid outputs, run **Sudden stop** and look for **Cloud mode** and both timers. Open **AppSync → Monitoring** and **Lambda → Monitor** for activity. To verify the fallback without touching AWS, temporarily move `amplify_outputs.json` outside the project, restart Vite in cloud mode, and start a scenario. Restore the file and restart Vite before the next cloud test.

Suggested commit: `feat: poll cloud alerts with an offline fallback`

## Stage 5 · Run a small latency check

**Review charges and service limits before sending any traffic.** Even this smoke check can incur AppSync and Lambda charges. Check your AWS Budget and use an isolated sandbox. The app's 1,000-vehicle and 512 KiB request caps are demo limits. AWS separately documents a 6 MB synchronous Lambda invocation payload limit and AppSync request quotas. [AppSync pricing](https://aws.amazon.com/appsync/pricing/) · [Lambda pricing](https://aws.amazon.com/lambda/pricing/) · [AppSync quotas](https://docs.aws.amazon.com/general/latest/gr/appsync.html) · [Lambda Invoke limit](https://docs.aws.amazon.com/lambda/latest/api/API_Invoke.html)

```sh
npm run loadtest
npm run loadtest -- --run
```

The first command prints the scope and sends zero requests. The second reads the local sandbox outputs and sends six sequential queries each at 100, 500 and 1,000 vehicles, for 18 queries and zero DynamoDB writes. It stops on the first error. Expect a table with minimum, median, p95, and maximum round-trip times. With six samples the nearest-rank p95 equals the maximum. In **Lambda → Monitor** check the invocation and error graphs after the live check. Metrics can take a few minutes to appear.

Suggested commit: `test: add a bounded cloud latency script`

## Stage 6 · Deploy the demo branch

1. Push this repo to GitHub with the project at the repository root. In **AWS Amplify → Create new app**, select **GitHub**, authorize the connection, and choose the repo and `main` branch. Use a dedicated demo branch instead if `main` already serves another deployment.
2. Use a **fullstack Gen 2** branch deployment for the branch. Keep auto-build enabled for that branch if you want pushes to deploy automatically. Leave branch auto-detection and PR previews off for the demo so additional branches do not create extra environments. Keep the app root at the repo root and use the committed `amplify.yml`.
3. Use or create an Amplify service role with `AmplifyBackendDeployFullAccess`. Add the build environment variable `VITE_STORE=cloud` for the demo branch. Save and deploy. The console may arrange these settings differently over time. [Fullstack branch deployments](https://docs.amplify.aws/react/deploy-and-host/amplify-hosting/branch-deployments/) · [Amplify IAM policy](https://docs.amplify.aws/react/reference/iam-policy/)
4. The backend build runs `npx ampx pipeline-deploy --branch "$AWS_BRANCH" --app-id "$AWS_APP_ID"` using the Hosting build's own branch and app variables. That deploys the branch backend and writes branch-specific `amplify_outputs.json` in the build workspace before Vite bundles the frontend. The frontend checks the file exists and publishes `dist/`. If you later split backend and frontend builds, use the documented `npx ampx generate outputs --branch "$AWS_BRANCH" --app-id "$AWS_APP_ID"` command to fetch an already deployed backend's config. [Custom pipelines and generated outputs](https://docs.amplify.aws/react/deploy-and-host/amplify-hosting/custom-pipelines/)
5. Once the console shows a successful build, open the branch URL, select **Sudden stop**, and look for both cloud timers. In DynamoDB look for the **branch** tables in the same region, which are separate from the personal sandbox tables.

For a failed build, open the failed job in Amplify and find the first error in its backend or frontend phase. For `AccessDenied`, check the branch service role and account policies. For CloudFormation failures, open the sandbox or branch stack's **Events** tab and inspect the first failed resource. For npm or frontend failures, check the Node 22 image, lockfile, app root, generated outputs check, `VITE_STORE`, and the `dist` artifact path. For a successful build with offline alerts, check the function and resolver exist on that branch, the generated output belongs to that environment, and the public key has not expired.

**After the event**, stop the sandbox watcher and run `npx ampx sandbox delete` with the same profile and region used to create it. Delete the unused hosted demo app or branch through Amplify. In CloudFormation, DynamoDB, Lambda, and CloudWatch verify that no unused demo stacks, tables, functions, or log groups remain. Only remove resources you can identify as belonging to the demo. [Sandbox deletion and CLI options](https://docs.amplify.aws/react/reference/cli-commands/)

Suggested commit: `docs: configure and document Amplify Hosting deployment`

## Files added for AWS

| File | Purpose |
| --- | --- |
| `AWS.md` | Walks through the six stages, console checks, costs, and cleanup. |
| `amplify/backend.ts` | Registers the data API and the Lambda with Amplify Gen 2. |
| `amplify/tsconfig.json` | Type-checks backend code using the project's TypeScript settings plus Node types. |
| `amplify/data/resource.ts` | Defines both table models, the custom query and its response, and expiring public demo authorization. |
| `amplify/functions/calculate-alerts/resource.ts` | Defines the Lambda entry point and its timeout. |
| `amplify/functions/calculate-alerts/handler.ts` | Applies the shared trust rules and calculates alerts for a supplied snapshot. |
| `amplify/functions/calculate-alerts/request.ts` | Validates the JSON request and enforces the demo batch and size limits. |
| `amplify/functions/calculate-alerts/handler.test.ts` | Exercises the actual handler with simulated inputs and no AWS credentials. |
| `src/cloud/alertContract.ts` | Shares the request, response and size limits across the handler, app, and latency script. |
| `src/cloud/client.ts` | Configures the generated Amplify Data client and invokes the custom query. |
| `src/cloud/cloudSession.ts` | Loads generated outputs, persists and reloads one snapshot, calls Lambda, and measures the query RTT. |
| `src/store/amplifyStore.ts` | Maps the local Store interface to scoped, paginated Amplify Data operations. |
| `src/store/amplifyStore.test.ts` | Uses a mock Data client to verify mappings, pagination, expiry, and read errors. |
| `src/ui/useCloudAlerts.ts` | Schedules cloud polling and reports cloud and offline states to React. |
| `src/vite-env.d.ts` | Types the Vite store switch and glob import. |
| `scripts/loadtest.ts` | Runs a small opt-in latency sample and reports summary statistics. |
| `amplify.yml` | Defines the Hosting backend deployment, Vite build, and publish directory. |

The new runtime dependency is `aws-amplify`, which provides the generated Data client. The development dependencies `@aws-amplify/backend` and `@aws-amplify/backend-cli` define and deploy Gen 2 resources. `aws-cdk-lib` and `constructs` satisfy the Amplify infrastructure tooling's peers. `esbuild` bundles function and script code and `@types/node` supplies backend and script types.
