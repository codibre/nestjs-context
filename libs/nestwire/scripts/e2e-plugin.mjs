#!/usr/bin/env node
/**
 * E2E for the nestwire tsserver plugin (ts6 flavor), across package managers.
 *
 * For each manager (npm, pnpm, yarn) it builds a real consumer sandbox in a temp
 * dir — sibling folders, identical project files — that:
 *   - installs the COMPILED package from dist through a `file:` dependency;
 *   - enables the plugin via the tsconfig subpath `nestwire/plugin`;
 * then verifies, per sandbox:
 *   0. the sandbox is NOT picked up as part of any workspace (pnpm/yarn/npm);
 *   1. the subpath resolves through node_modules;
 *   2. the project type-checks (build);
 *   3. a REAL tsserver loads the plugin and reports its DI diagnostics;
 *   4. the `nestwire` CLI reports the same DI errors at build time (exit 1),
 *      since the `tsc` CLI itself never loads tsserver plugins (issue #23).
 *
 * Run: node scripts/e2e-plugin.mjs                  (all managers)
 *      E2E_PM=pnpm,yarn node scripts/e2e-plugin.mjs (subset)
 *      pnpm run test:e2e
 * Env: E2E_DEBUG=1
 */
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	checkNotInWorkspace,
	install,
	runSuite,
} from './e2e-sandbox.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB_DIR = path.resolve(HERE, '..');
const BASE = process.env.E2E_SANDBOX ?? path.join(os.tmpdir(), 'ntydi-e2e');
const PKG = 'nestwire';
const PLUGIN = `${PKG}/plugin`;
const DEBUG = process.env.E2E_DEBUG === '1';

// --- sandbox project definition (identical for every manager) ----------------

const pkgJson = {
	name: 'e2e-sandbox',
	private: true,
	version: '0.0.0',
	description: 'E2E sandbox: consumes nestwire from dist + loads its tsserver plugin',
	dependencies: { [PKG]: `file:${LIB_DIR}` },
	devDependencies: {
		// the convertModule fixtures use real NestJS decorators — @nestjs/common
		// is a peer dep of nestwire, so the sandbox must provide it explicitly.
		'@nestjs/common': '^11.1.21',
		typescript: '^6.0.0',
	},
};

const tsconfig = {
	compilerOptions: {
		target: 'ES2022',
		module: 'CommonJS',
		experimentalDecorators: true,
		strict: true,
		noEmit: true,
		skipLibCheck: true,
		plugins: [{ name: PLUGIN }],
		// Issue #29: the type-level shadow (@nestjs/config) is opt-in through
		// paths — types-only, Node still resolves the real package at runtime.
		// '@nestjs/config/real' keeps the real surface reachable; the e2e stub
		// stands in for it (the package is ESM-only in this registry). No
		// baseUrl: TS 6 deprecates it (TS5101); paths resolve relative to this
		// tsconfig without it.
		paths: {
			'@nestjs/config': ['./node_modules/nestwire/types/nestjs-config'],
			'@nestjs/config/real': ['./src/nestjs-config-real'],
		},
	},
	include: ['src'],
};

const fixtureFiles = {
	'src/decorators.ts': `export function Module(metadata?: unknown): (target: unknown) => void {
	void metadata;
	return (target: unknown): void => {
		void target;
	};
}
`,
	'src/types.ts': `export interface AppConfig {
	url: string;
}

export abstract class DbClient {}

export class Clock {}
`,
	'src/bad.module.ts': `import { Module } from './decorators';
import { Clock } from './types';

export class Repo {
	constructor(private clock: Clock) {}
}

@Module({ providers: [Repo] })
export class AppModule {}
`,
	'src/good.module.ts': `import { Module } from './decorators';
import { Clock, DbClient } from './types';

export class Repo {
	constructor(
		private db: DbClient,
		private clock: Clock,
	) {}
}

@Module({ providers: [Repo, DbClient, Clock] })
export class AppModule {}
`,
	// convertModule coverage: real NestJS decorators + the compiled package.
	// The "third-party" module is a plain DynamicModule-shaped value; the
	// export contract is declared by hand via convertModule's type argument.
	'src/convert-good.module.ts': `import { Inject, Injectable, Module } from '@nestjs/common';
import { convertModule } from 'nestwire';

export const CACHE = 'CACHE';

@Injectable()
export class CacheService {
	readonly tag = 'cache';
}

const ThirdPartyCache = {
	module: class CacheHost {},
	providers: [{ provide: CACHE, useClass: CacheService }],
	exports: [CACHE],
};

// The declared surface includes the CACHE token — the consumer resolves it.
const CacheModule = convertModule<[typeof CACHE]>(ThirdPartyCache);

@Injectable()
export class ReportService {
	constructor(@Inject(CACHE) private readonly cache: CacheService) {}
}

@Module({
	imports: [CacheModule],
	providers: [ReportService],
	exports: [],
})
export class AppModule {}
`,
	'src/convert-bad.module.ts': `import { Inject, Injectable, Module } from '@nestjs/common';
import { convertModule } from 'nestwire';

export const CACHE = 'CACHE';

@Injectable()
export class CacheService {
	readonly tag = 'cache';
}

const ThirdPartyCache = {
	module: class CacheHost {},
	providers: [{ provide: CACHE, useClass: CacheService }],
	exports: [CACHE],
};

// The declared contract OMITS the CACHE token on purpose: the consumer injects
// it and the plugin must report the very dependency Nest could not resolve at
// bootstrap — same provider, same token.
const CacheModule = convertModule<[CacheService]>(ThirdPartyCache);

@Injectable()
export class ReportService {
	constructor(@Inject(CACHE) private readonly cache: CacheService) {}
}

@Module({
	imports: [CacheModule],
	providers: [ReportService],
	exports: [],
})
export class AppModule {}
`,
	'src/app-logger.module.ts': `import { Module } from './decorators';

export class AppLogger {}

@Module({ providers: [AppLogger], exports: [AppLogger] })
export class AppLoggerModule {}

export class PrivateLogger {}

@Module({ providers: [PrivateLogger] })
export class PrivateLoggerModule {}
`,
	'src/useexisting-good.module.ts': `import { Module } from './decorators';
import { AppLogger, AppLoggerModule } from './app-logger.module';

export class Handler {
	constructor(private logger: AppLogger) {}
}

// #29 regression: useExisting to a token EXPORTED by the imported module
// resolves — Nest boots, the plugin stays silent (parity fixture p27).
@Module({
	imports: [AppLoggerModule],
	providers: [Handler, { provide: 'LOGGER', useExisting: AppLogger }],
})
export class UseExistingGoodModule {}
`,
	'src/useexisting-bad.module.ts': `import { Module } from './decorators';
import { PrivateLogger, PrivateLoggerModule } from './app-logger.module';

// #29 regression: useExisting to a token the imported module PROVIDES but
// does not EXPORT — Nest fails at bootstrap, the plugin must report it
// (parity fixture p28).
@Module({
	imports: [PrivateLoggerModule],
	providers: [{ provide: 'LOGGER', useExisting: PrivateLogger }],
})
export class UseExistingBadModule {}
`,
};

// Issue #29 fixtures: the registerGlobal escape hatch + the type-level shadow
// (@nestjs/config). The stub stands in for the real package's types — the
// package is ESM-only in this registry, and these suites are type-only anyway
// (tsserver / CLI never execute the modules). The shadow is consumed through
// the tsconfig paths above.
Object.assign(fixtureFiles, {
	'src/nestjs-config-real.d.ts': `import { DynamicModule } from '@nestjs/common';

export interface ConfigModuleOptions {
	isGlobal?: boolean;
}

export declare class ConfigService {
	get(key: string): string | undefined;
}

export declare class ConfigModule {
	static forRoot(options?: ConfigModuleOptions): Promise<DynamicModule>;
}
`,
	'src/register-global-good.module.ts': `import { registerGlobal } from 'nestwire';
import { Module } from './decorators';

export class MetricsService {}

// #29 escape hatch: the token is declared resolved everywhere, so the consumer
// injects it without importing any module (parity fixture p34).
registerGlobal([MetricsService]);

export class Consumer {
	constructor(private readonly metrics: MetricsService) {}
}

@Module({ providers: [Consumer] })
export class RegisterGlobalGoodModule {}
`,
	'src/register-global-bad.module.ts': `import { Module } from './decorators';

export class UnregisteredService {}

export class Consumer {
	constructor(private readonly unregistered: UnregisteredService) {}
}

@Module({ providers: [Consumer] })
export class RegisterGlobalBadModule {}
`,
	'src/config-global-good.module.ts': `import { Module } from './decorators';
import { ConfigModule, ConfigService } from '@nestjs/config';

export class FeatureService {
	constructor(private readonly config: ConfigService) {}
}

@Module({ providers: [FeatureService] })
export class FeatureModule {}

// #29: isGlobal promotes ConfigService program-wide (parity fixture p30); the
// shadow stamps the brand on forRoot. Clean under tsserver + CLI.
@Module({
	imports: [ConfigModule.forRoot({ isGlobal: true }), FeatureModule],
})
export class AppModule {}
`,
});

function writeSandbox(sandbox) {
	fs.rmSync(sandbox, { recursive: true, force: true });
	fs.mkdirSync(path.join(sandbox, 'src'), { recursive: true });
	fs.writeFileSync(path.join(sandbox, 'package.json'), `${JSON.stringify(pkgJson, null, 2)}\n`);
	fs.writeFileSync(path.join(sandbox, 'tsconfig.json'), `${JSON.stringify(tsconfig, null, 2)}\n`);
	for (const [rel, content] of Object.entries(fixtureFiles)) {
		fs.writeFileSync(path.join(sandbox, rel), content);
	}
}

function checkResolution(sandbox) {
	const req = createRequire(path.join(sandbox, 'noop.js'));
	const resolved = req.resolve(PLUGIN);
	const expected = path.join('dist', 'plugin', 'index.js');
	if (!resolved.endsWith(expected)) {
		throw new Error(`expected resolution to end with ${expected}, got ${resolved}`);
	}
	return 'exports map ok';
}

function checkBuild(sandbox) {
	const tsc = path.join(sandbox, 'node_modules', 'typescript', 'bin', 'tsc');
	execFileSync(process.execPath, [tsc, '-p', path.join(sandbox, 'tsconfig.json')], {
		stdio: DEBUG ? 'inherit' : 'pipe',
		timeout: 120000,
	});
	return 'tsc clean';
}

// --- real tsserver driver ----------------------------------------------------

function tsserverDiagnostics(sandbox, file) {
	return new Promise((resolve, reject) => {
		const tsserver = path.join(sandbox, 'node_modules', 'typescript', 'lib', 'tsserver.js');
		const proc = spawn(process.execPath, [tsserver], {
			cwd: sandbox,
			stdio: ['pipe', 'pipe', 'pipe'],
		});
		let buffer = '';
		let stderr = '';
		let settled = false;
		const pending = new Map();

		const done = (err, val) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			try {
				proc.stdin.end();
			} catch {
				/* already closed */
			}
			proc.kill();
			if (err) reject(err);
			else resolve(val);
		};
		const timer = setTimeout(
			() => done(new Error(`tsserver timeout after 60s. stderr tail: ${stderr.slice(-400)}`)),
			60000,
		);

		proc.stderr.on('data', (d) => {
			stderr += d.toString('utf8');
		});
		proc.stdout.on('data', (chunk) => {
			const text = chunk.toString('utf8');
			if (DEBUG) process.stdout.write(`[tsserver] ${text}`);
			buffer += text;
			let nl;
			while ((nl = buffer.indexOf('\n')) !== -1) {
				const line = buffer.slice(0, nl).trim();
				buffer = buffer.slice(nl + 1);
				if (!line || line.startsWith('Content-Length:')) continue;
				let msg;
				try {
					msg = JSON.parse(line);
				} catch {
					continue;
				}
				if (msg.type === 'response' && pending.has(msg.request_seq)) {
					const cb = pending.get(msg.request_seq);
					pending.delete(msg.request_seq);
					cb(msg);
				}
			}
		});
		proc.on('error', (e) => done(e));

		let seq = 0;
		const send = (command, args, expectResponse) => {
			const s = ++seq;
			proc.stdin.write(`${JSON.stringify({ seq: s, type: 'request', command, arguments: args })}\n`);
			if (!expectResponse) return undefined;
			return new Promise((res) => pending.set(s, res));
		};

		(async () => {
			try {
				send('open', { file }, false);
				const resp = await send('semanticDiagnosticsSync', { file, includeLinePosition: false }, true);
				if (!resp.success) throw new Error(`semanticDiagnosticsSync failed: ${resp.message}`);
				done(null, resp.body ?? []);
			} catch (e) {
				done(e);
			}
		})();
	});
}

// Files opened in tsserver, the expected plugin-diagnostic count, and (for the
// failing cases) the message fragments that prove the diagnostic names the
// same provider and token Nest would fail on at bootstrap.
const TSSERVER_CASES = [
	{ rel: 'src/bad.module.ts', expected: 1 },
	{ rel: 'src/good.module.ts', expected: 0 },
	{
		rel: 'src/convert-bad.module.ts',
		expected: 1,
		includes: ['CACHE', 'ReportService'],
	},
	{ rel: 'src/convert-good.module.ts', expected: 0 },
	{ rel: 'src/useexisting-good.module.ts', expected: 0 },
	{
		rel: 'src/useexisting-bad.module.ts',
		expected: 1,
		includes: ['PrivateLogger', 'LOGGER'],
	},
	// Issue #29: registerGlobal escape hatch + the type-level shadow.
	{ rel: 'src/register-global-good.module.ts', expected: 0 },
	{
		rel: 'src/register-global-bad.module.ts',
		expected: 1,
		includes: ['UnregisteredService'],
	},
	{ rel: 'src/config-global-good.module.ts', expected: 0 },
];

async function checkTsserver(sandbox) {
	let code;
	for (const c of TSSERVER_CASES) {
		const diags = await tsserverDiagnostics(sandbox, path.join(sandbox, c.rel));
		const plugin = diags.filter((d) => d.source === 'nestwire');
		if (plugin.length !== c.expected) {
			throw new Error(
				`${c.rel}: expected ${c.expected} plugin diagnostic(s), got ${plugin.length}: ${JSON.stringify(diags)}`,
			);
		}
		for (const needle of c.includes ?? []) {
			// semanticDiagnosticsSync carries the message in `text` (not `message`).
			if (!plugin.some((d) => String(d.text ?? d.message ?? '').includes(needle))) {
				throw new Error(
					`${c.rel}: expected a plugin diagnostic mentioning '${needle}', got ${JSON.stringify(plugin)}`,
				);
			}
		}
		code ??= plugin[0]?.code;
	}
	const counts = TSSERVER_CASES.map((c) =>
		`${path.basename(c.rel, '.ts')}=${c.expected}`,
	).join(', ');
	return `${counts} (code ${code})`;
}

// The build-time face of the same engine (issue #23): the tsserver plugin only
// runs inside the editor, so `tsc` builds silently pass broken wiring. The CLI
// must fail the build on the bad fixtures and stay silent on the good ones.
function checkCli(sandbox) {
	const cli = path.join(
		sandbox,
		'node_modules',
		'nestwire',
		'dist',
		'cli',
		'index.js',
	);
	if (!fs.existsSync(cli)) {
		throw new Error(`CLI entry not found in the installed package: ${cli}`);
	}
	let status = 0;
	let out = '';
	try {
		out = execFileSync(process.execPath, [cli, sandbox], {
			encoding: 'utf8',
			timeout: 120000,
		});
	} catch (err) {
		status = err.status ?? 1;
		out = `${err.stdout ?? ''}${err.stderr ?? ''}`;
	}
	if (status !== 1) {
		throw new Error(
			`expected CLI exit 1 on the bad sandbox, got ${status}. output:\n${out}`,
		);
	}
	const errorLines = out.split('\n').filter((l) => l.includes('error TS6130'));
	// `bad.module.ts(` must not match inside `convert-bad.module.ts(` or
	// `useexisting-bad.module.ts(` — the leading character class keeps the
	// fixtures apart.
	const plainBad = errorLines.filter((l) => /(^|[^-])bad\.module\.ts\(/.test(l));
	const convertBad = errorLines.filter((l) =>
		l.includes('convert-bad.module.ts('),
	);
	const useExistingBad = errorLines.filter((l) =>
		l.includes('useexisting-bad.module.ts('),
	);
	const registerGlobalBad = errorLines.filter((l) =>
		l.includes('register-global-bad.module.ts('),
	);
	const good = errorLines.filter((l) => /(^|[^-])good\.module\.ts\(/.test(l));
	if (
		plainBad.length !== 1 ||
		convertBad.length !== 1 ||
		useExistingBad.length !== 1 ||
		registerGlobalBad.length !== 1 ||
		good.length !== 0 ||
		errorLines.length !== 4
	) {
		throw new Error(`unexpected CLI diagnostics:\n${out}`);
	}
	if (
		!out.includes('Clock') ||
		!out.includes('CACHE') ||
		!out.includes('PrivateLogger') ||
		!out.includes('UnregisteredService')
	) {
		throw new Error(`CLI output misses the token names:\n${out}`);
	}
	return 'exit=1, bad+convert-bad+useexisting-bad+register-global-bad reported, good clean';
}

// --- runner ------------------------------------------------------------------

await runSuite({
	libDir: LIB_DIR,
	base: BASE,
	sandboxPrefix: 'ntydi-e2e',
	okMessage: 'E2E OK — plugin works through a real tsserver on every manager',
	failMessage: 'E2E FAILED',
	worker: async (sandbox, pm, steps) => {
		writeSandbox(sandbox);
		steps.push(`workspace:${checkNotInWorkspace(sandbox)}`);
		steps.push(install(pm, sandbox, DEBUG));
		steps.push(`resolve:${checkResolution(sandbox)}`);
		steps.push(`build:${checkBuild(sandbox)}`);
		steps.push(`tsserver:${await checkTsserver(sandbox)}`);
		steps.push(`cli:${checkCli(sandbox)}`);
	},
});
