// Seeds a deployed stage with the pilot area, test accounts and (optionally) the real admin.
// Safe to run again: it resets the test accounts to their seeded state. Owner: P1.
//
//   corepack pnpm --filter @frostlink/scripts seed -- --stage dev [--admin-email you@college.ac.in]
//
// --admin-email makes an existing user (they must have signed in once) the admin. It is read
// from the command line only, so no real email is ever committed.
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import {
  AdminCreateUserCommand,
  AdminGetUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  UsernameExistsException,
} from '@aws-sdk/client-cognito-identity-provider';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  GetParameterCommand,
  ParameterNotFound,
  PutParameterCommand,
  SSMClient,
} from '@aws-sdk/client-ssm';
import {
  DynamoAreaStore,
  DynamoUserStore,
  newUserRecord,
  toUserItem,
  type UserRecord,
} from '@frostlink/backend';
import { APPROVAL_DAYS, type ApprovalRecord, type PersonRef } from '@frostlink/shared';
import {
  PILOT_AREA,
  TEST_ACCOUNTS,
  TEST_MANAGER_GROUP,
  testPasswordParameter,
  type TestAccount,
} from './lib/test-accounts.ts';

const { values } = parseArgs({
  options: {
    stage: { type: 'string', default: 'dev' },
    'admin-email': { type: 'string' },
  },
});
const stage = values.stage;
if (stage !== 'dev') throw new Error('Test accounts are for the dev stage only');

const ssm = new SSMClient({});
const cognito = new CognitoIdentityProviderClient({});
const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

async function parameter(name: string): Promise<string> {
  const result = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  const value = result.Parameter?.Value;
  if (!value) throw new Error(`SSM parameter ${name} is empty`);
  return value;
}

/** The shared test password, created once and kept in SSM (never in git). */
async function testPassword(): Promise<string> {
  const name = testPasswordParameter(stage);
  try {
    return await parameter(name);
  } catch (error) {
    if (!(error instanceof ParameterNotFound)) throw error;
    const password = `Fl-${randomBytes(18).toString('base64url')}9a`;
    await ssm.send(
      new PutParameterCommand({
        Name: name,
        Value: password,
        Type: 'SecureString',
        Description: 'Password of every FrostLink dev test account (scripts/seed.ts)',
      }),
    );
    say(`Created ${name}`);
    return password;
  }
}

async function cognitoSub(userPoolId: string, email: string): Promise<string | null> {
  try {
    const user = await cognito.send(
      new AdminGetUserCommand({ UserPoolId: userPoolId, Username: email }),
    );
    return user.UserAttributes?.find((attribute) => attribute.Name === 'sub')?.Value ?? null;
  } catch {
    return null;
  }
}

async function ensureCognitoUser(
  userPoolId: string,
  email: string,
  password: string,
): Promise<string> {
  try {
    await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: userPoolId,
        Username: email,
        MessageAction: 'SUPPRESS', // never email example.com
        UserAttributes: [
          { Name: 'email', Value: email },
          { Name: 'email_verified', Value: 'true' },
        ],
      }),
    );
  } catch (error) {
    if (!(error instanceof UsernameExistsException)) throw error;
  }
  await cognito.send(
    new AdminSetUserPasswordCommand({
      UserPoolId: userPoolId,
      Username: email,
      Password: password,
      Permanent: true,
    }),
  );
  const sub = await cognitoSub(userPoolId, email);
  if (!sub) throw new Error(`No sub for ${email}`);
  return sub;
}

function profileFor(
  account: TestAccount,
  userId: string,
  approver: PersonRef & { group: string },
  now: Date,
): UserRecord {
  const base: UserRecord = {
    ...newUserRecord(userId, account.email, now),
    displayName: account.displayName,
  };
  switch (account.role) {
    case 'ADMIN':
      return { ...base, role: 'ADMIN', managerGroup: 'FrostLink pilot team (test)' };
    case 'MANAGER':
      return {
        ...base,
        role: 'MANAGER',
        managerOf: [PILOT_AREA.areaId],
        managerGroup: TEST_MANAGER_GROUP,
        managerAppointedAt: now.toISOString(),
      };
    case 'MEMBER':
      return base;
    case 'APPLICANT':
    case 'APPROVED':
    case 'TRUSTED': {
      const applied: UserRecord = {
        ...base,
        fullName: `${account.displayName} Test`,
        organisation: 'Test college',
        helpOffered: account.jobTypes,
        volunteerStatus: 'APPLICANT',
        applicationAreaId: PILOT_AREA.areaId,
        applicationSubmittedAt: now.toISOString(),
      };
      if (account.role === 'APPLICANT') return applied;
      return {
        ...applied,
        volunteerStatus: account.role,
        approvalAreaIds: [PILOT_AREA.areaId],
        approvalJobTypes: account.jobTypes,
        approvedBy: approver,
        approvedAt: now.toISOString(),
        approvalExpiresAt: new Date(now.getTime() + APPROVAL_DAYS * 86_400_000).toISOString(),
        offersNow: account.jobTypes,
        // 21 Dec: test volunteers are delivery partners, so the scenarios get deliveries.
        deliveryPartner: true,
      };
    }
  }
}

/** Deletes a test account's history (applications, approvals, decisions, role changes). */
async function clearHistory(usersTable: string, userId: string): Promise<void> {
  const result = await dynamo.send(
    new QueryCommand({
      TableName: usersTable,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': `USER#${userId}` },
      ProjectionExpression: 'pk, sk',
    }),
  );
  const keys = (result.Items ?? []).filter((item) => item.sk !== 'PROFILE');
  for (let start = 0; start < keys.length; start += 25) {
    await dynamo.send(
      new BatchWriteCommand({
        RequestItems: {
          [usersTable]: keys
            .slice(start, start + 25)
            .map((key) => ({ DeleteRequest: { Key: { pk: String(key.pk), sk: String(key.sk) } } })),
        },
      }),
    );
  }
}

async function main(): Promise<void> {
  const userPoolId = await parameter(`/frostlink/${stage}/user-pool-id`);
  const usersTable = await parameter(`/frostlink/${stage}/users-table-name`);
  const password = await testPassword();
  const userStore = new DynamoUserStore(usersTable);
  const areaStore = new DynamoAreaStore(usersTable);
  const now = new Date();

  const ids = new Map<string, string>();
  for (const account of TEST_ACCOUNTS) {
    ids.set(account.key, await ensureCognitoUser(userPoolId, account.email, password));
  }
  const manager1 = TEST_ACCOUNTS.find((account) => account.key === 'manager1');
  const approver = {
    userId: ids.get('manager1') ?? '',
    displayName: manager1?.displayName ?? '',
    group: TEST_MANAGER_GROUP,
  };

  const managers: Record<string, string> = {};
  for (const account of TEST_ACCOUNTS) {
    const userId = ids.get(account.key) ?? '';
    await clearHistory(usersTable, userId);
    const profile = profileFor(account, userId, approver, now);
    await dynamo.send(new PutCommand({ TableName: usersTable, Item: toUserItem(profile) }));
    if (profile.approvedBy) {
      const approval: ApprovalRecord = {
        approvedBy: { userId: approver.userId, displayName: approver.displayName },
        approvedAt: now.toISOString(),
        meetingMode: 'IN_PERSON',
        idTypeChecked: 'COLLEGE_ID',
        reference: { name: 'Test Reference', relation: 'Faculty advisor (test)' },
        areaIds: profile.approvalAreaIds,
        jobTypes: profile.approvalJobTypes,
        level: profile.volunteerStatus === 'TRUSTED' ? 'TRUSTED' : 'APPROVED',
        expiresAt: profile.approvalExpiresAt ?? '',
      };
      await dynamo.send(
        new PutCommand({
          TableName: usersTable,
          Item: { pk: `USER#${userId}`, sk: `APPROVAL#${now.toISOString()}`, ...approval },
        }),
      );
    }
    if (profile.role === 'MANAGER') managers[userId] = TEST_MANAGER_GROUP;
    say(`  ${account.role.padEnd(9)} ${account.email}`);
  }

  await areaStore.put({ ...PILOT_AREA, centre: { ...PILOT_AREA.centre }, managers });
  say(`Area ${PILOT_AREA.areaId} with ${String(Object.keys(managers).length)} managers`);

  const adminEmail = values['admin-email'];
  if (adminEmail) {
    const sub = await cognitoSub(userPoolId, adminEmail);
    if (!sub) throw new Error('That email has not signed in yet; sign in once in the app first');
    const existing = (await userStore.get(sub)) ?? newUserRecord(sub, adminEmail, now);
    await dynamo.send(
      new PutCommand({
        TableName: usersTable,
        Item: toUserItem({
          ...existing,
          role: 'ADMIN',
          managerGroup: existing.managerGroup ?? 'FrostLink pilot team',
        }),
      }),
    );
    say('Admin set for the given email');
  }
  say(`Done. Test password: SSM ${testPasswordParameter(stage)}`);
}

await main();
