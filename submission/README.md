# SURAKACCHA | Winter Hacks

For the consolidated AWS overview, use the [one-page chart](SURAKACCHA-one-chart.pdf), [high-resolution image](SURAKACCHA-one-chart.png) or [editable diagram](SURAKACCHA-one-chart.drawio).

Use [the overview image](SURAKACCHA-1.png) for a single architecture upload or [the five-page PDF](SURAKACCHA-architecture.pdf) for the full submission. Open [the editable source](SURAKACCHA.drawio) in diagrams.net. The numbered PNGs correspond to the PDF pages.

1. System overview and deployment status
2. Amplify Gen 2 and AWS SAM data paths
3. GPS warning decisions and opt-in impact reporting
4. Simulator rules, evaluation and optional speed archive
5. Demonstration walkthrough

## Submission description

SURAKACCHA demonstrates how two equipped vehicles can share motion updates to flag a possible stop ahead. A computer hosts the current demo. A separate simulator explores time to hazard and fog visibility. The project includes AWS configurations for simulated traffic, short-lived phone sessions and optional speed-study storage. A five-participant road-impact workflow creates a draft for review. Cloud deployment is unverified and email delivery is disabled.

## Implementation references

- [Simulator and Amplify setup](../AWS.md) and [Amplify Data documentation](https://docs.amplify.aws/react/build-a-backend/data/set-up-data/)
- [Paired-phone template](../infra/live.yaml) and [AWS SAM HTTP API documentation](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-resource-httpapi.html)
- [Pilot instructions](../LIVE_DRIVE.md) and [optional speed study](../LIVE_TELEMETRY.md)
