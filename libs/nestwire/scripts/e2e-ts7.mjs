#!/usr/bin/env node
/**
 * E2E for the nestwire ANALYZER against TypeScript 7, across package
 * managers.
 *
 * The ts6 tsserver plugin cannot load under TS 7 (tsgo), so the ts7 experience
 * is the build-time analyzer: it reads `@Module` decorators through TypeScript's
 * NATIVE client API (`typescript/sync` + `typescript/ast`). This E2E proves that
 * path works against a real TS 7 project, on npm, pnpm and yarn.
 *
 * For each manager it builds a consumer sandbox in a temp dir that:
 *   - installs the COMPILED package from dist through a `file:` dependency;
 *   - installs TypeScript 7 as a devDependency;
 * then verifies:
 *   0. the sandbox is NOT picked up as part of any workspace;
 *   1. the installed TypeScript is 7.x and the analyzer resolves the ts7 flavor;
 *   2. `analyzeFile` extracts the `@Module` metadata (providers/exports/imports/
 *      reexports, including a descriptor) via the native API.
 *
 * Run: node scripts/e2e-ts7.mjs                  (all managers)
 *      E2E_PM=pnpm,yarn node scripts/e2e-ts7.mjs (subset)
 *      pnpm run test:e2e:ts7
 * Env: E2E_DEBUG=1
 */
import { execFileSync } from 'node:child_process';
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
const BASE = process.env.E2E_SANDBOX ?? path.join(os.tmpdir(), 'ntydi-e2e-ts7');
const PKG = 'nestwire';
const DEBUG = process.env.E2E_DEBUG === '1';

// --- sandbox project definition (identical for every manager) ----------------

const pkgJson = {
	name: 'e2e-ts7-sandbox',
	private: true,
	version: '0.0.0',
	description: 'E2E sandbox: runs the nestwire analyzer against TypeScript 7',
	dependencies: { [PKG]: `file:${LIB_DIR}` },
	devDependencies: { typescript: '^7.0.0' },
};

// Self-contained fixture: the analyzer reads decorators syntactically and does
// not need @nestjs/common installed. `declare` keeps it valid TS with no runtime.
const fixtureModule = `declare function Module(metadata?: unknown): ClassDecorator;

class Logger {}
class Clock {}
class DbClient {}

class Repo {
	constructor(private db: DbClient) {}
}

class DbModule {}
class SharedModule {}

@Module({
	providers: [Repo, Logger, { provide: DbClient, useClass: Repo }],
	exports: [Repo],
	imports: [DbModule],
	reexports: [SharedModule],
})
export class AppModule {}
`;

const tsconfig = {
	compilerOptions: {
		target: 'ES2022',
		module: 'CommonJS',
		experimentalDecorators: true,
		strict: true,
		noEmit: true,
		skipLibCheck: true,
	},
	include: ['src'],
};

function writeSandbox(sandbox) {
	fs.rmSync(sandbox, { recursive: true, force: true });
	fs.mkdirSync(path.join(sandbox, 'src'), { recursive: true });
	fs.writeFileSync(path.join(sandbox, 'package.json'), `${JSON.stringify(pkgJson, null, 2)}\n`);
	fs.writeFileSync(path.join(sandbox, 'tsconfig.json'), `${JSON.stringify(tsconfig, null, 2)}\n`);
	fs.writeFileSync(path.join(sandbox, 'src', 'app.module.ts'), fixtureModule);
}

function assertEq(actual, expected, label) {
	const a = JSON.stringify(actual);
	const e = JSON.stringify(expected);
	if (a !== e) {
		throw new Error(`${label}: expected ${e}, got ${a}`);
	}
}

/** Loads the installed analyzer from the sandbox and exercises the ts7 path. */
function checkAnalyzer(sandbox) {
	const req = createRequire(path.join(sandbox, 'noop.js'));
	const { analyzeFile, detectTsFlavor, installedTsVersion } = req(`${PKG}/analyzer`);

	const version = installedTsVersion(sandbox);
	if (!/^7\./.test(version)) {
		throw new Error(`expected the sandbox TypeScript to be 7.x, got "${version}"`);
	}
	const flavor = detectTsFlavor(sandbox);
	if (flavor !== 'ts7') {
		throw new Error(`expected the analyzer to resolve the ts7 flavor, got "${flavor}"`);
	}

	const fixture = path.join(sandbox, 'src', 'app.module.ts');
	const modules = analyzeFile(fixture, { projectDir: sandbox });
	if (DEBUG) console.log('[analyzer] modules =', JSON.stringify(modules, null, 2));

	assertEq(modules.length, 1, 'module count');
	const m = modules[0];
	assertEq(m.className, 'AppModule', 'className');
	assertEq(m.decoratorName, 'Module', 'decoratorName');

	// providers: Repo, Logger, { provide: DbClient, useClass: Repo }
	assertEq(m.providers.length, 3, 'providers length');
	assertEq([m.providers[0].kind, m.providers[0].name], ['class', 'Repo'], 'provider[0]');
	assertEq([m.providers[1].kind, m.providers[1].name], ['class', 'Logger'], 'provider[1]');
	assertEq(m.providers[2].kind, 'descriptor', 'provider[2] kind');
	assertEq(m.providers[2].useClass, 'Repo', 'provider[2] useClass');

	assertEq(
		m.exports.map((t) => t.name),
		['Repo'],
		'exports',
	);
	assertEq(
		m.imports.map((t) => t.name),
		['DbModule'],
		'imports',
	);
	assertEq(
		m.reexports.map((t) => t.name),
		['SharedModule'],
		'reexports',
	);

	return `ts7 flavor on TS ${version} — 1 module, providers/exports/imports/reexports extracted`;
}

/**
 * #30 regression: on a TS 7 project the CLI cannot run the engine (the tsgo
 * native API does not expose the checker yet) — it must exit 2 with the
 * documented guard message instead of crashing or silently passing. This slot
 * FLIPS to exit 0/1 (clean / DI errors) when the TS 7 port lands (#30
 * acceptance criterion 1); until then the guard behavior is the contract.
 */
function checkCliTs7Guard(sandbox) {
	const cli = path.join(
		sandbox,
		'node_modules',
		'nestwire',
		'dist',
		'cli',
		'index.js',
	);
	let status = 0;
	let out = '';
	try {
		out = execFileSync(process.execPath, [cli, sandbox], {
			encoding: 'utf8',
			timeout: 120000,
			stdio: ['ignore', 'pipe', 'pipe'],
		});
	} catch (err) {
		status = err.status ?? 1;
		out = `${err.stdout ?? ''}${err.stderr ?? ''}`;
	}
	if (status !== 2 || !out.includes('TypeScript 7')) {
		throw new Error(
			`expected the TS 7 CLI guard (exit 2 + message), got ${status}:\n${out}`,
		);
	}
	return 'exit=2, TS 7 guard message';
}

// --- runner ------------------------------------------------------------------

await runSuite({
	libDir: LIB_DIR,
	base: BASE,
	sandboxPrefix: 'ntydi-e2e-ts7',
	okMessage:
		'E2E(ts7) OK — analyzer reads @Module through the native TS 7 API on every manager',
	failMessage: 'E2E(ts7) FAILED',
	worker: (sandbox, pm, steps) => {
		writeSandbox(sandbox);
		steps.push(`workspace:${checkNotInWorkspace(sandbox)}`);
		steps.push(install(pm, sandbox, DEBUG));
		steps.push(checkAnalyzer(sandbox));
		steps.push(checkCliTs7Guard(sandbox));
	},
});