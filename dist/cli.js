#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { HtdigestFile } from './auth/digest-file.js';
import { startServer } from './server.js';
import { compileToDirectory, DEFAULT_APPLICATION_NAME, formatDiagnostic } from './compiler/index.js';
import { createDeployEnvironment, deployToCloudflare } from './deploy.js';
void main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
async function main(args) {
    if (args[0] === 'compile') {
        const options = parseCompileArgs(args.slice(1));
        const result = await compileToDirectory(options);
        if (options.format === 'turbowarp-json' && options.name === undefined) {
            console.warn(`The application is named ${DEFAULT_APPLICATION_NAME}. ` +
                'Deploying another project under the same name replaces it; pass --name to tell them apart.');
        }
        if (result.lock !== undefined && result.lock.extensions.length > 0) {
            const versions = result.lock.extensions.map(({ packageName, packageVersion }) => `${packageName}@${packageVersion}`);
            console.log(`Extensions: ${versions.join(', ')}`);
        }
        for (const diagnostic of result.diagnostics) {
            console.warn(formatDiagnostic(diagnostic));
        }
        console.log(`Generated ${result.files.length} files in ${options.output}.`);
        return;
    }
    if (args[0] === 'deploy') {
        const options = parseDeployArgs(args.slice(1));
        await deployToCloudflare(options, createDeployEnvironment(options.directory, confirm));
        return;
    }
    const options = parseArgs(args);
    const server = startServer(toServerOptions(options));
    console.log(`turbowarp-http-server listening on ${options.tlsCert ? 'https' : 'http'}://${server.hostname}:${server.port}`);
    function shutdown(signal) {
        console.log(`Received ${signal}; shutting down.`);
        server
            .close()
            .catch((error) => {
            console.error(error);
            process.exitCode = 1;
        })
            .finally(() => {
            process.exit();
        });
    }
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
}
function parseArgs(args) {
    const options = {
        hostname: process.env.HOST ?? '127.0.0.1',
        port: parsePort(process.env.PORT ?? '8787'),
        community: isTruthy(process.env.COMMUNITY) ? {} : false
    };
    if (process.env.TURBOWARP_HTTP_DIGEST_FILE) {
        options.authDigestFile = process.env.TURBOWARP_HTTP_DIGEST_FILE;
    }
    if (process.env.TURBOWARP_HTTP_DIGEST_REALM) {
        options.authRealm = process.env.TURBOWARP_HTTP_DIGEST_REALM;
    }
    if (process.env.TURBOWARP_HTTP_TLS_CERT) {
        options.tlsCert = process.env.TURBOWARP_HTTP_TLS_CERT;
    }
    if (process.env.TURBOWARP_HTTP_TLS_KEY) {
        options.tlsKey = process.env.TURBOWARP_HTTP_TLS_KEY;
    }
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === '--host') {
            options.hostname = requireValue(args, index, '--host');
            index += 1;
        }
        else if (arg === '--port') {
            options.port = parsePort(requireValue(args, index, '--port'));
            index += 1;
        }
        else if (arg === '--community') {
            options.community = {};
        }
        else if (arg === '--enable-named-response-body') {
            options.namedResponseBody = true;
        }
        else if (arg === '--auth-digest') {
            options.authDigestFile = requireValue(args, index, '--auth-digest');
            index += 1;
        }
        else if (arg === '--auth-realm') {
            options.authRealm = requireValue(args, index, '--auth-realm');
            index += 1;
        }
        else if (arg === '--tls-cert') {
            options.tlsCert = requireValue(args, index, '--tls-cert');
            index += 1;
        }
        else if (arg === '--tls-key') {
            options.tlsKey = requireValue(args, index, '--tls-key');
            index += 1;
        }
        else if (arg === '--help' || arg === '-h') {
            printHelp();
            process.exit(0);
        }
        else {
            throw new Error(`Unknown argument: ${arg}`);
        }
    }
    if (options.authDigestFile && !options.authRealm) {
        throw new Error('--auth-realm is required when --auth-digest is specified.');
    }
    if (!options.authDigestFile && options.authRealm) {
        throw new Error('--auth-digest is required when --auth-realm is specified.');
    }
    if (Boolean(options.tlsCert) !== Boolean(options.tlsKey)) {
        throw new Error('--tls-cert and --tls-key must be specified together.');
    }
    return options;
}
function parseCompileArgs(args) {
    let input = '';
    let output = '';
    let format = 'turbowarp-json';
    let force = false;
    let name;
    let target;
    let targetConfig;
    let manifestLock;
    let namedResponseBody = false;
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === '--input') {
            input = requireValue(args, index, '--input');
            index += 1;
        }
        else if (arg === '--output') {
            output = requireValue(args, index, '--output');
            index += 1;
        }
        else if (arg === '--format') {
            const value = requireValue(args, index, '--format');
            if (value !== 'turbowarp-json' && value !== 'ir')
                throw new Error(`Invalid format: ${value}`);
            format = value;
            index += 1;
        }
        else if (arg === '--force') {
            force = true;
        }
        else if (arg === '--name') {
            name = requireValue(args, index, '--name');
            index += 1;
        }
        else if (arg === '--target') {
            target = requireValue(args, index, '--target');
            index += 1;
        }
        else if (arg === '--target-config') {
            targetConfig = requireValue(args, index, '--target-config');
            index += 1;
        }
        else if (arg === '--manifest-lock') {
            manifestLock = requireValue(args, index, '--manifest-lock');
            index += 1;
        }
        else if (arg === '--enable-named-response-body') {
            namedResponseBody = true;
        }
        else if (arg === '--help' || arg === '-h') {
            printCompileHelp();
            process.exit(0);
        }
        else {
            throw new Error(`Unknown compile argument: ${arg}`);
        }
    }
    if (!input)
        throw new Error('compile requires --input <file>.');
    if (!output)
        throw new Error('compile requires --output <directory>.');
    if (target === undefined)
        throw new Error('compile requires --target <id>.');
    if (manifestLock !== undefined && format !== 'turbowarp-json') {
        throw new Error('--manifest-lock requires --format turbowarp-json.');
    }
    return {
        input,
        output,
        format,
        force,
        target,
        namedResponseBody,
        ...(name === undefined ? {} : { name }),
        ...(targetConfig === undefined ? {} : { targetConfig }),
        ...(manifestLock === undefined ? {} : { manifestLock })
    };
}
function parseDeployArgs(args) {
    const options = { directory: '', update: false, yes: false, dryRun: false };
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === '--directory') {
            options.directory = requireValue(args, index, '--directory');
            index += 1;
        }
        else if (arg === '--account') {
            options.account = requireValue(args, index, '--account');
            index += 1;
        }
        else if (arg === '--secrets-file') {
            options.secretsFile = requireValue(args, index, '--secrets-file');
            index += 1;
        }
        else if (arg === '--update') {
            options.update = true;
        }
        else if (arg === '--yes') {
            options.yes = true;
        }
        else if (arg === '--dry-run') {
            options.dryRun = true;
        }
        else if (arg === '--help' || arg === '-h') {
            printDeployHelp();
            process.exit(0);
        }
        else {
            throw new Error(`Unknown deploy argument: ${arg}`);
        }
    }
    if (!options.directory)
        throw new Error('deploy requires --directory <directory>.');
    return options;
}
async function confirm(question) {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
        return null;
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
        return /^y(?:es)?$/iu.test((await prompt.question(`${question} [y/N] `)).trim());
    }
    finally {
        prompt.close();
    }
}
function toServerOptions(options) {
    const serverOptions = {
        hostname: options.hostname,
        port: options.port
    };
    if (options.community !== undefined)
        serverOptions.community = options.community;
    if (options.namedResponseBody !== undefined) {
        serverOptions.namedResponseBody = options.namedResponseBody;
    }
    const digestAuth = toDigestAuthOptions(options);
    if (digestAuth)
        serverOptions.digestAuth = digestAuth;
    if (options.tlsCert && options.tlsKey) {
        serverOptions.tls = {
            cert: readFileSync(options.tlsCert),
            key: readFileSync(options.tlsKey)
        };
    }
    return serverOptions;
}
function toDigestAuthOptions(options) {
    if (!options.authDigestFile || !options.authRealm)
        return undefined;
    return {
        realm: options.authRealm,
        credentials: new HtdigestFile(options.authDigestFile)
    };
}
function requireValue(args, index, name) {
    const value = args[index + 1];
    if (value === undefined || value.startsWith('--')) {
        throw new Error(`${name} requires a value.`);
    }
    return value;
}
function parsePort(value) {
    const port = Number.parseInt(value, 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`Invalid port: ${value}`);
    }
    return port;
}
function isTruthy(value) {
    return value === '1' || value === 'true' || value === 'yes';
}
function printHelp() {
    console.log(`Usage:
  turbowarp-http-server [--host <host>] [--port <port>]
  turbowarp-http-server compile --input <file> --output <directory> [options]
  turbowarp-http-server deploy --directory <directory> [options]

Starts the companion HTTP/WebSocket bridge for the TurboWarp extension.

Options:
  --host <host>  Hostname or address to bind. Defaults to HOST or 127.0.0.1.
  --port <port>  TCP port to bind. Defaults to PORT or 8787.
  --community    Enable the learning-only Scratch-like community routes.
  --enable-named-response-body Enable experimental named response blocks (default OFF).
  --auth-digest <file>
                 Enable HTTP Digest authentication using an htdigest file.
  --auth-realm <realm>
                 HTTP Digest authentication realm.
  --tls-cert <file>
                 Enable HTTPS with the certificate file.
  --tls-key <file>
                 Enable HTTPS with the private key file.
  -h, --help     Show this help.

Environment:
  TURBOWARP_HTTP_DIGEST_FILE
  TURBOWARP_HTTP_DIGEST_REALM
  TURBOWARP_HTTP_TLS_CERT
  TURBOWARP_HTTP_TLS_KEY
`);
}
function printCompileHelp() {
    console.log(`Usage: turbowarp-http-server compile --input <file> --output <directory> [options]

Compiles an accepted subset of a TurboWarp project or deploy IR to Hono deployment artifacts.

Options:
  --input <file>       TurboWarp project (.sb3 or project.json) or deploy IR JSON.
  --output <directory> Generated project directory.
  --format <format>    turbowarp-json (default) or ir.
  --name <name>        Application name, used for the Worker and its D1/R2 resources.
                       Give each project its own; the same name updates the same Worker.
  --target <id>        Required deployment target; for example cloudflare-workers.
  --target-config <file> Adapter config containing binding names, never secrets.
  --manifest-lock <file> Locked extension manifests, for an extension version that the compiler
                       does not recognize in the project by itself.
  --enable-named-response-body Enable the experimental named body IR operation (default OFF).
  --force              Replace generated files in a non-empty output directory.
  -h, --help           Show this help.
`);
}
function printDeployHelp() {
    console.log(`Usage: turbowarp-http-server deploy --directory <directory> [options]

Deploys an application compiled with --target cloudflare-workers to your Cloudflare account.
It shows what it will create or replace, and asks before changing anything.

Sign in first: run "npx wrangler login" in the directory, or set CLOUDFLARE_API_TOKEN.

Options:
  --directory <directory> Output directory of the compile command.
  --dry-run            Show what would be created or replaced, and stop.
  --update             Allow replacing a Worker with the same name.
  --yes                Deploy without asking. Does not include --update.
  --account <id>       Cloudflare account, when there are several.
                       Defaults to CLOUDFLARE_ACCOUNT_ID.
  --secrets-file <file> .env or JSON file with secrets, passed on to Wrangler.
  -h, --help           Show this help.
`);
}
//# sourceMappingURL=cli.js.map