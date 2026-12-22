#!/usr/bin/env node
/**
 * E2E for the nestwire Nest CLI plugin (issue #25), on the default `tsc`
 * builder — what a plain `nest build`/`nest start` uses.
 *
 * For each manager it builds a consumer sandbox in a temp dir that:
 *   - installs the COMPILED package from dist through a `file:` dependency,
 *     plus @nestjs/cli and TypeScript;
 *   - enables the plugin the Nest-native way, `nest-cli.json` →
 *     `compilerOptions.plugins: [{ "name": "nestwire" }]` (the same literal
 *     `nestwire/plugin` entry tsserver resolves);
 * then verifies, per sandbox:
 *   0. the sandbox is NOT picked up as part of any workspace;
 *   1. `nest build` on the BAD fixture FAILS (non-zero exit) and reports the
 *      nestwire TS6130 diagnostic through Nest's own formatting;
 *   2. `nest build` on the GOOD fixture passes cleanly (exit 0, no TS6130).
 *
 * Verified combination: @nestjs/cli 11.x + TypeScript 5.9 (the CLI's tsc
 * builder requires the traditional programmatic API). The webpack/swc/rspack
 * builders wire plugins differently and are out of scope (issue #25).
 *
 * Run: node scripts/e2e-nest-build.mjs           (default: pnpm only)
 *      E2E_PM=npm,pnpm,yarn node scripts/e2e-nest-build.mjs   (all managers)
 *      pnpm run test:e2e:nest
 * Env: E2E_DEBUG=1
 */
import { execFileSync } from 'node:child_process';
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
const BASE =
	process.env.E2E_SANDBOX ?? path.join(os.tmpdir(), 'nestwire-e2e-nest');
const PKG = 'nestwire';
const DEBUG = process.env.E2E_DEBUG === '1';

// --- sandbox project definition ----------------------------------------------

const pkgJson = {
	name: 'e2e-nest-sandbox',
	private: true,
	version: '0.0.0',
	description: 'E2E sandbox: consumes nestwire from dist as a Nest CLI plugin',
	dependencies: {
		[PKG]: `file:${LIB_DIR}`,
		'@nestjs/cli': '^11.0.0',
		// The type-level shadow (issue #29) imports DynamicModule from
		// @nestjs/common; the sandbox must provide it.
		'@nestjs/common': '^11.1.21',
		typescript: '^5.9.0',
	},
};

const nestCliJson = {
	collection: '@nestjs/schematics',
	sourceRoot: 'src',
	compilerOptions: {
		plugins: [{ name: PKG }],
	},
};

const tsconfig = {
	compilerOptions: {
		module: 'commonjs',
		target: 'ES2021',
		experimentalDecorators: true,
		emitDecoratorMetadata: true,
		declaration: true,
		removeComments: true,
		outDir: './dist',
		baseUrl: './',
		// Issue #29: the type-level shadow (@nestjs/config) is opt-in through
		// paths — types-only. The stub stands in for the real package (ESM-only
		// in this registry); nest build is type-only here.
		paths: {
			'@nestjs/config': ['./node_modules/nestwire/types/nestjs-config'],
			'@nestjs/config/real': ['./src/nestjs-config-real'],
		},
		incremental: true,
		skipLibCheck: true,
		strictNullChecks: true,
		noImplicitAny: true,
		strictBindCallApply: true,
		forceConsistentCasingInFileNames: true,
		esModuleInterop: true,
	},
	include: ['src'],
};

// Self-contained fixture: the engine reads decorators through the program, it
// does not need @nestjs/common installed.
const sharedFiles = {
	'src/decorators.ts': `export function Module(metadata?: unknown): (target: unknown) => void {
	void metadata;
	return (target: unknown): void => {
		void target;
	};
}
`,
	'src/types.ts': `export class Clock {}
`,
	'src/app-logger.module.ts': `import { Module } from './decorators';

export class AppLogger {}

@Module({ providers: [AppLogger], exports: [AppLogger] })
export class AppLoggerModule {}
`,
	'src/useexisting-good.module.ts': `import { Module } from './decorators';
import { AppLogger, AppLoggerModule } from './app-logger.module';

export class Handler {
	constructor(private logger: AppLogger) {}
}

// #29 regression: cross-module useExisting + direct injection must stay
// clean under nest build (parity fixture p27).
@Module({
	imports: [AppLoggerModule],
	providers: [Handler, { provide: 'LOGGER', useExisting: AppLogger }],
})
export class UseExistingGoodModule {}
`,
};

// Issue #29: the type-level shadow (@nestjs/config) under nest build — the
// recommended surface. The stub stands in for the real package's types (the
// package is ESM-only in this registry); nest build is type-only here.
Object.assign(sharedFiles, {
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
	'src/config-global-good.module.ts': `import { Module } from './decorators';
import { ConfigModule, ConfigService } from '@nestjs/config';

export class FeatureService {
	constructor(private readonly config: ConfigService) {}
}

@Module({ providers: [FeatureService] })
export class FeatureModule {}

// #29: isGlobal promotes ConfigService program-wide (parity fixture p30); the
// shadow stamps the brand on forRoot. Clean under nest build.
@Module({
	imports: [ConfigModule.forRoot({ isGlobal: true }), FeatureModule],
})
export class AppModule {}
`,
});

const badModule = `import { Module } from './decorators';
import { Clock } from './types';

export class Repo {
	constructor(private clock: Clock) {}
}

@Module({ providers: [Repo] })
export class AppModule {}
`;

const goodModule = `import { Module } from './decorators';
import { Clock } from './types';

export class Repo {
	constructor(private clock: Clock) {}
}

@Module({ providers: [Repo, Clock] })
export class AppModule {}
`;

function writeSandbox(sandbox, moduleFile, moduleSource) {
	fs.rmSync(sandbox, { recursive: true, force: true });
	fs.mkdirSync(path.join(sandbox, 'src'), { recursive: true });
	fs.writeFileSync(
		path.join(sandbox, 'package.json'),
		`${JSON.stringify(pkgJson, null, 2)}\n`,
	);
	fs.writeFileSync(
		path.join(sandbox, 'nest-cli.json'),
		`${JSON.stringify(nestCliJson, null, 2)}\n`,
	);
	fs.writeFileSync(
		path.join(sandbox, 'tsconfig.json'),
		`${JSON.stringify(tsconfig, null, 2)}\n`,
	);
	for (const [rel, content] of Object.entries(sharedFiles)) {
		fs.writeFileSync(path.join(sandbox, rel), content);
	}
	fs.writeFileSync(path.join(sandbox, moduleFile), moduleSource);
}

/** Runs `nest build` in the sandbox; returns { status, output } (never throws). */
function nestBuild(sandbox) {
	const bin = path.join(
		sandbox,
		'node_modules',
		'@nestjs',
		'cli',
		'bin',
		'nest.js',
	);
	if (!fs.existsSync(bin)) {
		throw new Error(`@nestjs/cli binary not found in the sandbox: ${bin}`);
	}
	let status = 0;
	let out = '';
	try {
		out = execFileSync(process.execPath, [bin, 'build'], {
			cwd: sandbox,
			encoding: 'utf8',
			timeout: 180000,
			stdio: ['ignore', 'pipe', 'pipe'],
		});
	} catch (err) {
		status = err.status ?? 1;
		out = `${err.stdout ?? ''}${err.stderr ?? ''}`;
	}
	return { status, output: out };
}

function resetBuildCache(sandbox) {
	fs.rmSync(path.join(sandbox, 'dist'), { recursive: true, force: true });
	for (const entry of fs.readdirSync(sandbox)) {
		if (entry.endsWith('.tsbuildinfo')) {
			fs.rmSync(path.join(sandbox, entry), { force: true });
		}
	}
}

function checkBadFailsBuild(sandbox) {
	const { status, output } = nestBuild(sandbox);
	if (status === 0) {
		throw new Error(
			`expected nest build to FAIL on the bad fixture, but it exited 0`,
		);
	}
	for (const needle of ['TS6130', 'nestwire:', 'Clock']) {
		if (!output.includes(needle)) {
			throw new Error(`nest build output misses '${needle}':\n${output}`);
		}
	}
	return `exit=${status}, TS6130 + nestwire + Clock reported`;
}

function checkGoodPassesBuild(sandbox) {
	fs.rmSync(path.join(sandbox, 'src', 'bad.module.ts'), { force: true });
	fs.writeFileSync(path.join(sandbox, 'src', 'good.module.ts'), goodModule);
	resetBuildCache(sandbox);
	const { status, output } = nestBuild(sandbox);
	if (status !== 0) {
		throw new Error(
			`expected nest build to PASS on the good fixture, got exit ${status}:\n${output}`,
		);
	}
	if (output.includes('TS6130')) {
		throw new Error(`good fixture reported TS6130:\n${output}`);
	}
	return 'exit=0, silent';
}

// --- runner ------------------------------------------------------------------

await runSuite({
	libDir: LIB_DIR,
	base: BASE,
	sandboxPrefix: 'nestwire-nest',
	defaults: ['pnpm'],
	okMessage:
		'E2E(nest) OK — nest build fails on broken wiring and passes clean projects',
	failMessage: 'E2E(nest) FAILED',
	worker: (sandbox, pm, steps) => {
		writeSandbox(sandbox, 'src/bad.module.ts', badModule);
		steps.push(`workspace:${checkNotInWorkspace(sandbox)}`);
		steps.push(install(pm, sandbox, DEBUG));
		steps.push(`bad:${checkBadFailsBuild(sandbox)}`);
		steps.push(`good:${checkGoodPassesBuild(sandbox)}`);
	},
});