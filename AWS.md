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
