import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

/**
 * Deploys a generated Cloudflare Workers application with the Wrangler of that application.
 *
 * Every step can run again: a deployment that stopped halfway continues when the command is repeated.
 * Nothing is ever deleted, and credentials stay between the user and Wrangler.
 */

export interface DeployOptions {
  directory: string;
  account?: string;
  /** Allows replacing a Worker that exists already. */
  update: boolean;
  /** Skips the confirmation, but does not stand for `update`. */
  yes: boolean;
  /** Stops after showing what would happen. */
  dryRun: boolean;
  /** Passed to Wrangler as is; this command never reads it. */
  secretsFile?: string;
}

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface DeployEnvironment {
  /** Runs a command in the generated project. `quiet` keeps its output from the user. */
  run(
    command: 'npm' | 'wrangler',
    args: readonly string[],
    options: {quiet: boolean; env?: Readonly<Record<string, string>>}
  ): Promise<CommandResult>;
  isInstalled(): boolean;
  /** Returns null when there is nobody to ask. */
  confirm(question: string): Promise<boolean | null>;
  fetch(url: string): Promise<{status: number; text(): Promise<string>}>;
  wait(milliseconds: number): Promise<void>;
  log(message: string): void;
  accountId?: string;
}

interface Application {
  worker: string;
  account?: string;
  database?: string;
  bucket?: string;
  requiredSettings: readonly string[];
}

const AUTH_SETTINGS: Readonly<Record<string, readonly string[]>> = {
  'auth:trusted-access-jwt': ['CF_ACCESS_TEAM_DOMAIN', 'CF_ACCESS_AUD'],
  'auth:external-jwt': ['JWT_ISSUER', 'JWT_AUDIENCE', 'JWT_JWKS_URL']
};
/** A new workers.dev address takes a while to answer everywhere. */
const CHECK_ATTEMPTS = 10;
const CHECK_INTERVAL_MS = 3_000;

export async function deployToCloudflare(options: DeployOptions, environment: DeployEnvironment): Promise<void> {
  const log = (message: string): void => environment.log(message);
  const application = await readApplication(options.directory);
  if (options.secretsFile !== undefined && !existsSync(options.secretsFile)) {
    throw new Error(`The secrets file does not exist: ${options.secretsFile}`);
  }
  if (!environment.isInstalled()) {
    log('Installing the dependencies of the generated application.');
    await must(environment.run('npm', ['install', '--no-audit', '--no-fund'], {quiet: false}), 'npm install');
  }

  const account = await chooseAccount(options.account ?? application.account ?? environment.accountId, environment);
  const env = {CLOUDFLARE_ACCOUNT_ID: account.id};
  const wrangler = (args: readonly string[], quiet = true, extra: Readonly<Record<string, string>> = {}) =>
    environment.run('wrangler', args, {quiet, env: {...env, ...extra}});

  const workerExists = await findWorker(application.worker, wrangler);
  const databaseExists = application.database !== undefined && (await findDatabase(application.database, wrangler));

  log(describePlan(application, account, workerExists, databaseExists));
  if (workerExists && !options.update) {
    const message =
      `A Worker named ${application.worker} exists already. If it is this project, pass --update to replace it. ` +
      'If not, compile the project again with another --name.';
    if (!options.dryRun) throw new Error(message);
    log(message);
  }
  if (application.requiredSettings.length > 0 && !workerExists && options.secretsFile === undefined) {
    throw new Error(
      `This application checks sign-ins and needs ${application.requiredSettings.join(', ')}. ` +
        'Write them to a .env or JSON file outside the project and pass it with --secrets-file.'
    );
  }
  if (options.dryRun) {
    log('Nothing was changed, because of --dry-run.');
    return;
  }
  if (!options.yes) {
    const answer = await environment.confirm('Continue?');
    if (answer === null) throw new Error('Nobody can confirm this deployment. Pass --yes to deploy without asking.');
    if (!answer) {
      log('Nothing was changed.');
      return;
    }
  }

  const done: string[] = [];
  let targets: string[];
  try {
    // The database comes first, so that the Worker is never public without its tables.
    if (application.database !== undefined) {
      if (!databaseExists) {
        log(`Creating the D1 database ${application.database}.`);
        await must(wrangler(['d1', 'create', application.database]), 'wrangler d1 create');
        done.push(`created the D1 database ${application.database}`);
      }
      log('Preparing the tables.');
      await must(wrangler(['d1', 'migrations', 'apply', application.database, '--remote'], false), 'wrangler d1 migrations apply');
      done.push('prepared the tables');
    }
    log(`Deploying the Worker ${application.worker}.`);
    targets = await deployWorker(options, wrangler);
  } catch (error) {
    const progress = done.length === 0 ? 'Nothing was deployed.' : `Already done: ${done.join(', ')}. Nothing was undone.`;
    throw new Error(`${messageOf(error)}\n${progress} Run the same command again to continue.`, {cause: error});
  }

  const url = targets.find((target) => target.startsWith('https://') && !target.includes('*'));
  if (url === undefined) {
    log('Deployed. Wrangler reported no address to check; see its output above.');
    return;
  }
  log((await answers(url, environment))
    ? `Deployed, and it answers: ${url}`
    : `Deployed to ${url}, but it has not answered as expected yet. A new address can take a few minutes; open it to check.`);
}

type Wrangler = (args: readonly string[], quiet?: boolean, extra?: Readonly<Record<string, string>>) => Promise<CommandResult>;

async function readApplication(directory: string): Promise<Application> {
  const manifest = await readGenerated(directory, 'turbowarp-server.generated.json');
  if (object(manifest.adapter).id !== 'cloudflare-workers') {
    throw new Error('Only applications compiled with --target cloudflare-workers can be deployed.');
  }
  const config = await readGenerated(directory, 'wrangler.jsonc');
  if (typeof config.name !== 'string') throw new Error('wrangler.jsonc has no Worker name.');
  const [database] = array(config.d1_databases).map(object);
  const [bucket] = array(config.r2_buckets).map(object);
  if (database?.database_id === 'replace-me') {
    throw new Error('This application was compiled by an older version. Compile it again, or remove "database_id" from wrangler.jsonc.');
  }
  return {
    worker: config.name,
    requiredSettings: array(manifest.requirements).flatMap((requirement) => AUTH_SETTINGS[String(requirement)] ?? []),
    ...(typeof config.account_id === 'string' ? {account: config.account_id} : {}),
    ...(typeof database?.database_name === 'string' ? {database: database.database_name} : {}),
    ...(typeof bucket?.bucket_name === 'string' ? {bucket: bucket.bucket_name} : {})
  };
}

async function readGenerated(directory: string, file: string): Promise<Record<string, unknown>> {
  const path = join(directory, file);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    throw new Error(`${path} was not found. Pass the --output directory of the compile command.`);
  }
  try {
    // The generated file has comments only on lines of their own.
    return object(JSON.parse(text.replace(/^\s*\/\/.*$/gmu, '')));
  } catch {
    throw new Error(`${path} cannot be read. Compile the project again.`);
  }
}

async function chooseAccount(
  wanted: string | undefined,
  environment: DeployEnvironment
): Promise<{id: string; name?: string}> {
  const result = await environment.run('wrangler', ['whoami', '--json'], {quiet: true});
  const user = parseJson(result.stdout);
  if (user !== undefined && object(user).loggedIn === false) {
    throw new Error(
      'Wrangler is not signed in to Cloudflare. In the generated directory, run "npx wrangler login", ' +
        'or set CLOUDFLARE_API_TOKEN, and try again.'
    );
  }
  if (result.code !== 0 || user === undefined) throw commandError('wrangler whoami', result);
  const accounts = array(object(user).accounts).map(object).flatMap(({id, name}) =>
    typeof id === 'string' ? [{id, ...(typeof name === 'string' ? {name} : {})}] : []
  );
  // An API token may be allowed to deploy to an account without being allowed to list it.
  if (wanted !== undefined) return accounts.find(({id}) => id === wanted) ?? {id: wanted};
  if (accounts.length === 1) return accounts[0]!;
  if (accounts.length === 0) throw new Error('Wrangler found no Cloudflare account. Pass one with --account <id>.');
  throw new Error(
    `There are several Cloudflare accounts. Pass one with --account <id>:\n${accounts.map(({id, name}) => `  ${id}  ${name ?? ''}`).join('\n')}`
  );
}

async function findWorker(name: string, wrangler: Wrangler): Promise<boolean> {
  const result = await wrangler(['deployments', 'list', '--name', name, '--json']);
  if (result.code === 0) return true;
  // The API codes for a Worker that does not exist.
  if (/\[code: (?:10007|10090)\]/u.test(result.stdout + result.stderr)) return false;
  throw commandError('wrangler deployments list', result);
}

async function findDatabase(name: string, wrangler: Wrangler): Promise<boolean> {
  const result = await wrangler(['d1', 'list', '--json']);
  const databases = parseJson(result.stdout);
  if (result.code !== 0 || !Array.isArray(databases)) throw commandError('wrangler d1 list', result);
  return databases.some((database) => object(database).name === name);
}

function describePlan(
  application: Application,
  account: {id: string; name?: string},
  workerExists: boolean,
  databaseExists: boolean
): string {
  const lines = [
    `Cloudflare account: ${account.name === undefined ? account.id : `${account.name} (${account.id})`}`,
    `  Worker ${application.worker}: ${workerExists ? 'replace the one that exists' : 'create'}`
  ];
  if (application.database !== undefined) {
    const state = databaseExists ? 'use the one that exists, with the data in it' : 'create';
    lines.push(`  D1 database ${application.database}: ${state}`);
  }
  if (application.bucket !== undefined) {
    lines.push(`  R2 bucket ${application.bucket}: create if it does not exist; otherwise use it, with the files in it`);
  }
  lines.push('Anyone who knows the address can use the Worker. Cloudflare may charge for it, depending on your plan.');
  return lines.join('\n');
}

async function deployWorker(options: DeployOptions, wrangler: Wrangler): Promise<string[]> {
  const directory = await mkdtemp(join(tmpdir(), 'tw-deploy-'));
  try {
    const output = join(directory, 'output.ndjson');
    const args = ['deploy', ...(options.secretsFile === undefined ? [] : ['--secrets-file', resolve(options.secretsFile)])];
    await must(wrangler(args, false, {WRANGLER_OUTPUT_FILE_PATH: output}), 'wrangler deploy');
    const entries = existsSync(output) ? (await readFile(output, 'utf8')).split('\n') : [];
    const deployed = entries.map(parseJson).map(object).find(({type}) => type === 'deploy');
    return array(deployed?.targets).filter((target) => typeof target === 'string');
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
}

/** Asks for a path that no script serves, so that checking a project never runs it. */
async function answers(url: string, environment: DeployEnvironment): Promise<boolean> {
  const probe = new URL(`/.well-known/turbowarp-http-server/check/deployment/${randomUUID()}/a/b/c/d`, url).href;
  for (let attempt = 0; attempt < CHECK_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await environment.wait(CHECK_INTERVAL_MS);
    try {
      const response = await environment.fetch(probe);
      // The answer of the generated application, not the page that Cloudflare shows for an unknown address.
      if (response.status === 404 && (await response.text()) === '404 Not Found') return true;
    } catch {
      // The address does not resolve yet.
    }
  }
  return false;
}

async function must(running: Promise<CommandResult>, name: string): Promise<void> {
  const result = await running;
  if (result.code !== 0) throw commandError(name, result);
}

function commandError(name: string, {code, stdout, stderr}: CommandResult): Error {
  const output = `${stderr}\n${stdout}`.trim();
  return new Error(`${name} failed with exit code ${code}.${output === '' ? '' : `\n${output}`}`);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Runs the commands for real. Wrangler is the one installed in the generated project. */
export function createDeployEnvironment(
  directory: string,
  confirm: DeployEnvironment['confirm'],
  variables: NodeJS.ProcessEnv = process.env
): DeployEnvironment {
  const wrangler = join(resolve(directory), 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  return {
    run(command, args, {quiet, env}) {
      const [file, parameters] = command === 'npm' ? ['npm', args] : [process.execPath, [wrangler, ...args]];
      return new Promise((fulfill, reject) => {
        const child = spawn(file, parameters, {
          cwd: directory,
          env: {...variables, ...env},
          // Without input, Wrangler takes its safe defaults instead of asking a question nobody sees.
          stdio: ['ignore', quiet ? 'pipe' : 'inherit', quiet ? 'pipe' : 'inherit'],
          // On Windows npm is a script, which only a shell can start. Its arguments are constant.
          shell: command === 'npm' && process.platform === 'win32'
        });
        const output = {stdout: '', stderr: ''};
        for (const name of ['stdout', 'stderr'] as const) {
          child[name]?.setEncoding('utf8').on('data', (chunk: string) => {
            output[name] += chunk;
          });
        }
        child.on('error', reject);
        child.on('close', (code) => fulfill({code: code ?? 1, ...output}));
      });
    },
    isInstalled: () => existsSync(wrangler),
    confirm,
    fetch: (url) => fetch(url, {redirect: 'manual', signal: AbortSignal.timeout(10_000)}),
    wait: (milliseconds) => new Promise((done) => setTimeout(done, milliseconds)),
    log: (message) => console.log(message),
    ...(variables.CLOUDFLARE_ACCOUNT_ID ? {accountId: variables.CLOUDFLARE_ACCOUNT_ID} : {})
  };
}
