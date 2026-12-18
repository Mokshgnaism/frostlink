# Core stack

SAM stack `frostlink-core-<stage>` in `ap-south-1`. The infrastructure is owned by P1. Sections add their resources to `template.yaml` in their own marked blocks.

So far it contains sign-in (Cognito email codes sent through SES), the pre-sign-up trigger, the `Users` table and SSM parameters for the other stacks.

## One-time setup per AWS account

1. Install the **AWS CLI** and **SAM CLI**, then sign in: `aws configure` or `aws sso login`.
2. Create and verify the email address that sends sign-in codes:

   ```bash
   aws sesv2 create-email-identity --email-identity <sender-email> --region ap-south-1
   ```

   Click the link in the verification email. The identity ARN is
   `arn:aws:ses:ap-south-1:<account-id>:identity/<sender-email>`.

3. **Request SES production access** in the console (SES → Account dashboard). Until it is granted, codes reach only verified addresses, up to 200 a day. Verify every tester's address in the meantime, with the same command as step 2.

## Deploy

```bash
pnpm install
pnpm sam:build                      # bundles src/ with esbuild into dist/, then sam build
cd services/core
sam deploy --parameter-overrides \
  Stage=dev \
  SesFromEmail=<sender-email> \
  SesIdentityArn=arn:aws:ses:ap-south-1:<account-id>:identity/<sender-email>
```

The stack outputs `UserPoolId`, `WebClientId`, `TestClientId` (dev only) and `UsersTableName`. The same values are stored in SSM under `/frostlink/<stage>/…`.

## Check sign-in after deploying

1. In the Cognito console, open the user pool. Confirm that **Sign-in → Choice-based sign-in** lists *Email message one-time password*, and note the code lifetime. `OTP-2` needs 5 minutes or less.
2. Sign up and sign in from the web app (P4), or from the AWS CLI:

   ```bash
   aws cognito-idp sign-up --client-id <WebClientId> --username <your-email> \
     --user-attributes Name=email,Value=<your-email> --region ap-south-1
   aws cognito-idp initiate-auth --client-id <WebClientId> --auth-flow USER_AUTH \
     --auth-parameters USERNAME=<your-email>,PREFERRED_CHALLENGE=EMAIL_OTP --region ap-south-1
   aws cognito-idp respond-to-auth-challenge --client-id <WebClientId> --challenge-name EMAIL_OTP \
     --session <Session> --challenge-responses USERNAME=<your-email>,EMAIL_OTP_CODE=<code> --region ap-south-1
   ```

   The last call returns tokens. That proves `OTP-1` end to end.
