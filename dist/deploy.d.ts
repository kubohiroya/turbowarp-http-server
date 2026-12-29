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
    run(command: 'npm' | 'wrangler', args: readonly string[], options: {
        quiet: boolean;
        env?: Readonly<Record<string, string>>;
    }): Promise<CommandResult>;
    isInstalled(): boolean;
    /** Returns null when there is nobody to ask. */
    confirm(question: string): Promise<boolean | null>;
    fetch(url: string): Promise<{
        status: number;
        text(): Promise<string>;
    }>;
    wait(milliseconds: number): Promise<void>;
    log(message: string): void;
    accountId?: string;
}
export declare function deployToCloudflare(options: DeployOptions, environment: DeployEnvironment): Promise<void>;
/** Runs the commands for real. Wrangler is the one installed in the generated project. */
export declare function createDeployEnvironment(directory: string, confirm: DeployEnvironment['confirm'], variables?: NodeJS.ProcessEnv): DeployEnvironment;
