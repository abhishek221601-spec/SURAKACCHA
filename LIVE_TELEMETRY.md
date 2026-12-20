# SURAKACCHA controlled-course speed study

Use two Android phones in two equipped cars on a permitted private course. The recorder is for post-run observation. Keep the simulator and its staged alerts in separate tabs and keep the drivers' attention on the course.

## Record and compare

Use the app's hosted HTTPS address or start a temporary HTTPS address using [the internet setup in the two-phone demo guide](PAIR_DEMO.md#use-separate-internet-connections).

1. Open the app over HTTPS on both phones with `?telemetry` at the end of its URL. Allow precise location for the browser and enable automatic date and time on both phones.
2. While parked, choose **Lead vehicle** on the first phone and **Following vehicle** on the second. Mount the phones, start recording, and keep both pages in the foreground. Carry out the course operator's agreed test run. Use a passenger or the operator to handle the phones.
3. Once parked again, stop both recordings and download both JSON files. Transfer the files privately to one device and import each under its corresponding role. Review the lead speed changes and the closest usable follower readings.

Each phone measures its own horizontal ground speed. Android browsers can return a missing speed or interrupt sampling, especially when backgrounded. The app keeps missing values as missing and filters uncertain readings. Timestamps, speed, accuracy and fix quality are included in the files. The page leaves latitude and longitude out of the exports and keeps the samples in memory until download. [W3C Geolocation specification](https://www.w3.org/TR/geolocation/)

The speed-change filter is an exploratory review setting. A close timestamp is evidence about when two measurements were taken. It cannot identify pedal use, distance between cars, lane membership, or a car with no phone. Forward collision warning requires validated measurements of the road ahead and vehicle spacing. [NHTSA driver assistance technologies](https://www.nhtsa.gov/vehicle-safety/driver-assistance-technologies)

## Optional AWS archive

The template creates a private S3 bucket for consented recordings, requires TLS for S3 requests, encrypts stored objects with S3-managed keys, and schedules objects under `closed-course/` for expiration after seven days. Storage and requests can incur charges. Only upload files you intend to share with authorized account users. Never send credentials in chat or commit them to Git. [AWS S3 bucket template reference](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-s3-bucket.html) · [S3 pricing](https://aws.amazon.com/s3/pricing/)

Use an authorized AWS role. Sign in yourself from Windows PowerShell. If your account uses IAM Identity Center, use the SSO setup documented by AWS instead of the first command. [AWS CLI console sign-in](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html) · [AWS CLI IAM Identity Center setup](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html)

```powershell
aws login --profile surakaccha-test --region ap-south-1
aws sts get-caller-identity --profile surakaccha-test --region ap-south-1
```

After verifying the account and region, run these from the project root. The deployment creates the archive and reads its generated bucket name. Confirm the stack shows `CREATE_COMPLETE` in the CloudFormation console and check **Block Public Access**, **Default encryption**, and **Lifecycle rules** on the bucket in the S3 console. [AWS CLI CloudFormation deploy](https://docs.aws.amazon.com/cli/latest/reference/cloudformation/deploy.html)

```powershell
aws cloudformation deploy --template-file infra/telemetry-storage.json --stack-name surakaccha-telemetry-test --profile surakaccha-test --region ap-south-1
$telemetryBucket = aws cloudformation describe-stacks --stack-name surakaccha-telemetry-test --query "Stacks[0].Outputs[?OutputKey=='TelemetryBucketName'].OutputValue | [0]" --output text --profile surakaccha-test --region ap-south-1
```

For an optional manual upload, replace the file path and use a distinct course-run folder. Keep this bucket separate from the public pair demo. [AWS CLI S3 copy](https://docs.aws.amazon.com/cli/latest/reference/s3/cp.html)

```powershell
aws s3 cp ".\surakaccha-lead-speed.json" "s3://$telemetryBucket/closed-course/run-01/lead.json" --profile surakaccha-test --region ap-south-1
```

When finished, empty the dedicated bucket in the S3 console, delete the `surakaccha-telemetry-test` stack in CloudFormation and sign out of the CLI session with `aws logout --profile surakaccha-test`. [AWS S3 bucket deletion](https://docs.aws.amazon.com/AmazonS3/latest/userguide/delete-bucket.html)
