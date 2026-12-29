import {mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {createServer, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {compileToDirectory} from '../src/compiler/index.js';
import {
  createDeployEnvironment,
  deployToCloudflare,
  type CommandResult,
  type DeployEnvironment,
  type DeployOptions
} from '../src/deploy.js';

const ACCOUNT = '0123456789abcdef0123456789abcdef';
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'tw-deploy-test-'));
  await compileToDirectory({
    input: 'examples/compiler/message-app.v2.ir.json',
    output: directory,
    format: 'ir',
    name: 'my-board',
    target: 'cloudflare-workers'
  });
});

afterEach(async () => {
  await rm(directory, {recursive: true, force: true});
});

/** Answers the commands from a table; `calls` keeps those that ran. */
class FakeEnvironment implements DeployEnvironment {
  public readonly calls: string[] = [];
  public readonly logs: string[] = [];
  public readonly environments: Array<Readonly<Record<string, string>> | undefined> = [];
  public installed = true;
  public answer: boolean | null = true;
  public page = '404 Not Found';
  public waits = 0;
  public accountId?: string;
  public readonly results: Record<string, Partial<CommandResult>> = {
    'wrangler whoami': {stdout: JSON.stringify({loggedIn: true, accounts: [{id: ACCOUNT, name: 'Class'}]})},
    'wrangler deployments': {code: 1, stderr: 'This request failed.\n  not found [code: 10007]'},
    'wrangler d1 list': {stdout: '[]'}
  };

  public async run(command: string, args: readonly string[], options: {env?: Readonly<Record<string, string>>}): Promise<CommandResult> {
    const call = [command, ...args].join(' ');
    this.calls.push(call);
    this.environments.push(options.env);
    const output = options.env?.WRANGLER_OUTPUT_FILE_PATH;
    if (output) await writeFile(output, `{"type":"wrangler-session"}\n${JSON.stringify({type: 'deploy', targets: ['https://my-board.class.workers.dev']})}\n`);
    const key = Object.keys(this.results).find((prefix) => call.startsWith(prefix));
    return {code: 0, stdout: '', stderr: '', ...(key === undefined ? {} : this.results[key])};
  }
  public isInstalled(): boolean {
    return this.installed;
  }
  public async confirm(): Promise<boolean | null> {
    return this.answer;
  }
  public async fetch(): Promise<{status: number; text(): Promise<string>}> {
    return {status: 404, text: async () => this.page};
  }
  public async wait(): Promise<void> {
    this.waits += 1;
  }
  public log(message: string): void {
    this.logs.push(message);
  }
  /** The commands that change something at Cloudflare. */
  public get changes(): string[] {
    return this.calls.filter((call) => /^wrangler (?:d1 create|d1 migrations|deploy(?: |$))/u.test(call));
  }
}

function deploy(environment: DeployEnvironment, options: Partial<DeployOptions> = {}): Promise<void> {
  return deployToCloudflare({directory, update: false, yes: false, dryRun: false, ...options}, environment);
}

describe('deploy', () => {
  it('prepares the database before the Worker and reports the address', async () => {
    const environment = new FakeEnvironment();
    await deploy(environment);

    expect(environment.changes).toEqual([
      'wrangler d1 create my-board-db',
      'wrangler d1 migrations apply my-board-db --remote',
      'wrangler deploy'
    ]);
    expect(environment.environments.at(-1)).toMatchObject({CLOUDFLARE_ACCOUNT_ID: ACCOUNT});
    expect(environment.logs.join('\n')).toContain(`Class (${ACCOUNT})`);
    expect(environment.logs.at(-1)).toBe('Deployed, and it answers: https://my-board.class.workers.dev');
  });

  it('changes nothing for --dry-run, a refusal, or when nobody can answer', async () => {
    const dryRun = new FakeEnvironment();
    await deploy(dryRun, {dryRun: true, yes: true});
    const refused = new FakeEnvironment();
    refused.answer = false;
    await deploy(refused);
    const unattended = new FakeEnvironment();
    unattended.answer = null;
    await expect(deploy(unattended)).rejects.toThrow('--yes');

    expect([dryRun.changes, refused.changes, unattended.changes]).toEqual([[], [], []]);
  });

  it('replaces a Worker only with --update, which --yes does not imply', async () => {
    const environment = new FakeEnvironment();
    environment.results['wrangler deployments'] = {stdout: '[]'};
    environment.results['wrangler d1 list'] = {stdout: '[{"name":"my-board-db"}]'};
    await expect(deploy(environment, {yes: true})).rejects.toThrow('--update');
    expect(environment.changes).toEqual([]);

    await deploy(environment, {yes: true, update: true});
    expect(environment.changes).toEqual(['wrangler d1 migrations apply my-board-db --remote', 'wrangler deploy']);
  });

  it('says that an existing database keeps its data', async () => {
    const environment = new FakeEnvironment();
    environment.results['wrangler d1 list'] = {stdout: '[{"name":"my-board-db"}]'};
    await deploy(environment, {dryRun: true});
    expect(environment.logs.join('\n')).toContain('D1 database my-board-db: use the one that exists, with the data in it');
  });

  it('does not take a failed lookup for a name that is free', async () => {
    const environment = new FakeEnvironment();
    environment.results['wrangler deployments'] = {code: 1, stderr: 'Authentication error [code: 10000]'};
    await expect(deploy(environment)).rejects.toThrow('code: 10000');
    expect(environment.changes).toEqual([]);
  });

  it('reports how far it came when a step fails', async () => {
    const environment = new FakeEnvironment();
    environment.results['wrangler d1 migrations'] = {code: 1};
    await expect(deploy(environment)).rejects.toThrow(/created the D1 database my-board-db\. Nothing was undone/u);
    expect(environment.changes).not.toContain('wrangler deploy');
  });

  it('asks for a sign-in and for the account when there are several', async () => {
    const environment = new FakeEnvironment();
    environment.results['wrangler whoami'] = {code: 1, stdout: '{"loggedIn":false}'};
    await expect(deploy(environment)).rejects.toThrow('wrangler login');

    environment.results['wrangler whoami'] = {
      stdout: JSON.stringify({loggedIn: true, accounts: [{id: 'a', name: 'A'}, {id: 'b', name: 'B'}]})
    };
    await expect(deploy(environment)).rejects.toThrow('--account');
    await deploy(environment, {account: 'b'});
    expect(environment.environments.at(-1)).toMatchObject({CLOUDFLARE_ACCOUNT_ID: 'b'});
  });

  it('installs the dependencies once', async () => {
    const environment = new FakeEnvironment();
    environment.installed = false;
    await deploy(environment, {dryRun: true});
    expect(environment.calls[0]).toBe('npm install --no-audit --no-fund');
  });

  it('needs the settings of an application that checks sign-ins, and passes the file on unread', async () => {
    const path = join(directory, 'turbowarp-server.generated.json');
    const manifest = JSON.parse(await readFile(path, 'utf8')) as {requirements: string[]};
    manifest.requirements.push('auth:external-jwt');
    await writeFile(path, JSON.stringify(manifest));
    const environment = new FakeEnvironment();
    await expect(deploy(environment)).rejects.toThrow('JWT_ISSUER, JWT_AUDIENCE, JWT_JWKS_URL');
    expect(environment.changes).toEqual([]);

    const secretsFile = join(directory, 'secrets.env');
    await expect(deploy(environment, {secretsFile})).rejects.toThrow('does not exist');
    await writeFile(secretsFile, 'JWT_ISSUER=confidential');
    await deploy(environment, {secretsFile});
    expect(environment.calls.at(-1)).toBe(`wrangler deploy --secrets-file ${secretsFile}`);
    expect(environment.logs.join('\n')).not.toContain('confidential');
  });

  it('says so when the address does not answer like the application', async () => {
    const environment = new FakeEnvironment();
    environment.page = '<h1>There is nothing here yet</h1>';
    await deploy(environment);
    expect(environment.logs.at(-1)).toContain('has not answered as expected yet');
    expect(environment.waits).toBe(9);
  });

  it('stops at a directory that is not a current Workers application', async () => {
    await expect(deploy(new FakeEnvironment(), {directory: tmpdir()})).rejects.toThrow('was not found');
    const path = join(directory, 'wrangler.jsonc');
    const config = await readFile(path, 'utf8');
    await writeFile(path, config.replace('"database_name"', '"database_id": "replace-me", "database_name"'));
    await expect(deploy(new FakeEnvironment())).rejects.toThrow('older version');
  });
});

describe('deploy with the real Wrangler and a local stand-in for the Cloudflare API', () => {
  let server: Server;
  let requests: string[];

  beforeEach(async () => {
    requests = [];
    server = cloudflare(requests);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    await symlink(resolve('node_modules'), join(directory, 'node_modules'), 'junction');
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  });

  it('deploys, and updates the same Worker and database', async () => {
    const logs: string[] = [];
    const environment: DeployEnvironment = {
      ...createDeployEnvironment(directory, async () => null, {
        PATH: process.env.PATH,
        HOME: directory,
        CI: 'true',
        CLOUDFLARE_API_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        CLOUDFLARE_API_TOKEN: 'local-test',
        WRANGLER_LOG_PATH: join(directory, 'logs'),
        WRANGLER_SEND_METRICS: 'false'
      }),
      fetch: async () => ({status: 404, text: async () => '404 Not Found'}),
      log: (message) => logs.push(message)
    };
    await deploy(environment, {yes: true});
    expect(logs.at(-1)).toBe('Deployed, and it answers: https://my-board.class.workers.dev');
    await expect(deploy(environment, {yes: true})).rejects.toThrow('--update');
    await deploy(environment, {yes: true, update: true});

    expect(requests.filter((request) => request === 'POST /d1/database')).toHaveLength(1);
    const migrated = requests.findIndex((request) => request.endsWith('/query'));
    const uploaded = requests.indexOf('PUT /workers/scripts/my-board');
    expect(migrated).toBeGreaterThan(-1);
    expect(uploaded).toBeGreaterThan(migrated);
  }, 60_000);
});

/** Implements the few API calls that a deployment makes. */
function cloudflare(requests: string[]): Server {
  const uuid = '11111111-1111-4111-8111-111111111111';
  let database: {uuid: string; name: string; version: string} | undefined;
  let worker = false;
  const applied: object[] = [];
  return createServer((request, response) => {
    let body = '';
    request.setEncoding('utf8').on('data', (chunk: string) => (body += chunk));
    request.on('end', () => {
      const {pathname} = new URL(request.url ?? '/', 'http://localhost');
      const path = pathname.replace(/^\/accounts\/[^/]+(?=\/)/u, '');
      const route = `${request.method} ${path}`;
      requests.push(route);
      const send = (result: unknown, code?: number): void => {
        response.writeHead(code === undefined ? 200 : 404, {'content-type': 'application/json'});
        response.end(JSON.stringify({
          success: code === undefined,
          errors: code === undefined ? [] : [{code, message: 'not found'}],
          messages: [],
          result,
          result_info: {page: 1, per_page: 100, count: 1, total_count: 1}
        }));
      };
      if (path === '/accounts') send([{id: ACCOUNT, name: 'Class'}]);
      else if (path === '/memberships') send([{account: {id: ACCOUNT, name: 'Class'}}]);
      else if (route === 'POST /d1/database') send((database = {uuid, name: (JSON.parse(body) as {name: string}).name, version: 'production'}));
      else if (path === '/d1/database') send(database ? [database] : []);
      else if (path.endsWith('/query')) {
        const {sql} = JSON.parse(body) as {sql: string};
        if (/INSERT INTO/iu.test(sql)) applied.push({id: 1, name: '0001_init.sql', applied_at: '2026-01-01'});
        send([{results: /SELECT[\s\S]*d1_migrations/iu.test(sql) ? applied : [], success: true, meta: {}}]);
      } else if (path.startsWith('/d1/database/')) send(database ?? null, database ? undefined : 7404);
      else if (path === '/workers/subdomain') send({subdomain: 'class'});
      else if (path.endsWith('/subdomain')) send({enabled: true, previews_enabled: true});
      else if (/\/(?:secrets|routes|domains\/records|schedules)$/u.test(path)) send([]);
      else if (route === 'PUT /workers/scripts/my-board' || route.startsWith('POST /workers/scripts/my-board')) {
        worker = true;
        send({id: uuid, tag: 'tag', etag: 'etag', deployment_id: uuid, startup_time_ms: 1, entry_point: 'index.js', metadata: {}, resources: {script: {etag: 'etag'}}});
      } else if (!worker && path.startsWith('/workers/')) send(null, path.startsWith('/workers/services/') ? 10090 : 10007);
      else if (path.startsWith('/workers/services/')) send({default_environment: {environment: 'production', script: {tag: 'tag', last_deployed_from: 'wrangler'}}});
      else if (path.endsWith('/deployments')) {
        send({deployments: [{id: uuid, source: 'wrangler', strategy: 'percentage', author_email: 'a@example.com', created_on: '2026-01-01T00:00:00Z', annotations: {}, versions: [{version_id: uuid, percentage: 100}]}]});
      } else if (path.endsWith('/settings')) send({bindings: [{type: 'd1', name: 'DB', id: uuid}]});
      else send({id: uuid, name: 'my-board', subdomain: {enabled: true, previews_enabled: true}, observability: {}});
    });
  });
}
