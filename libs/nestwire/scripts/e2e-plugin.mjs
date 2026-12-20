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
 *   3. a REAL tsserver loads the plugin and reports its DI diagnostics.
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

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB_DIR = path.resolve(HERE, '..');
const BASE = process.env.E2E_SANDBOX ?? path.join(os.tmpdir(), 'ntydi-e2e');
const PKG = 'nestwire';
const PLUGIN = `${PKG}/plugin`;
const DEBUG = process.env.E2E_DEBUG === '1';

const INSTALLERS = {
	npm: { cmd: 'npm', args: ['install', '--no-audit', '--no-fund', '--loglevel=error'], env: {} },
	pnpm: { cmd: 'pnpm', args: ['install'], env: {} },
	yarn: {
		cmd: 'yarn',
		args: ['install', '--non-interactive', '--silent'],
		env: { COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' },
	},
};

// --- sandbox project definition (identical for every manager) ----------------

const pkgJson = {
	name: 'e2e-sandbox',
	private: true,
	version: '0.0.0',
	description: 'E2E sandbox: consumes nestwire from dist + loads its tsserver plugin',
	dependencies: { [PKG]: `file:${LIB_DIR}` },
	devDependencies: { typescript: '^6.0.0' },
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
};

function writeSandbox(sandbox) {
	fs.rmSync(sandbox, { recursive: true, force: true });
	fs.mkdirSync(path.join(sandbox, 'src'), { recursive: true });
	fs.writeFileSync(path.join(sandbox, 'package.json'), `${JSON.stringify(pkgJson, null, 2)}\n`);
	fs.writeFileSync(path.join(sandbox, 'tsconfig.json'), `${JSON.stringify(tsconfig, null, 2)}\n`);
	for (const [rel, content] of Object.entries(fixtureFiles)) {
		fs.writeFileSync(path.join(sandbox, rel), content);
	}
}

/** Walks up from the sandbox asserting no workspace config would adopt it. */
function checkNotInWorkspace(sandbox) {
	let dir = sandbox;
	for (;;) {
		const pnpmWs = path.join(dir, 'pnpm-workspace.yaml');
		if (fs.existsSync(pnpmWs)) {
			throw new Error(`sandbox would join a pnpm workspace: ${pnpmWs}`);
		}
		const pkg = path.join(dir, 'package.json');
		if (fs.existsSync(pkg)) {
			const json = JSON.parse(fs.readFileSync(pkg, 'utf8'));
			if (json.workspaces) {
				throw new Error(`sandbox would join a workspace: ${pkg} has "workspaces"`);
			}
		}
		const parent = path.dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return 'standalone';
}

function install(pm, sandbox) {
	const { cmd, args, env } = INSTALLERS[pm];
	execFileSync(cmd, args, {
		cwd: sandbox,
		stdio: DEBUG ? 'inherit' : 'pipe',
		timeout: 300000,
		env: { ...process.env, ...env },
	});
	return `${cmd} ok`;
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

async function checkTsserver(sandbox) {
	const bad = path.join(sandbox, 'src', 'bad.module.ts');
	const good = path.join(sandbox, 'src', 'good.module.ts');

	const badDiags = await tsserverDiagnostics(sandbox, bad);
	const pluginBad = badDiags.filter((d) => d.source === 'nestwire');
	if (pluginBad.length !== 1) {
		throw new Error(
			`bad.module: expected 1 plugin diagnostic, got ${pluginBad.length}: ${JSON.stringify(badDiags)}`,
		);
	}

	const goodDiags = await tsserverDiagnostics(sandbox, good);
	const pluginGood = goodDiags.filter((d) => d.source === 'nestwire');
	if (pluginGood.length !== 0) {
		throw new Error(`good.module: expected 0 plugin diagnostics, got ${pluginGood.length}`);
	}
	return `bad=1, good=0 (code ${pluginBad[0].code})`;
}

// --- runner ------------------------------------------------------------------

const selected = process.env.E2E_PM
	? process.env.E2E_PM.split(',').map((s) => s.trim())
	: Object.keys(INSTALLERS);

console.log(`lib:      ${LIB_DIR}`);
console.log(`sandbox:  ${BASE}/<manager>`);
console.log(`managers: ${selected.join(', ')}\n`);

const results = [];
for (const pm of selected) {
	if (!INSTALLERS[pm]) {
		results.push([pm, false, `unknown manager "${pm}"`]);
		console.log(`  ❌ ${pm} — unknown manager`);
		continue;
	}
	const sandbox = path.join(BASE, `ntydi-e2e-${pm}`);
	const steps = [];
	try {
		writeSandbox(sandbox);
		steps.push(`workspace:${checkNotInWorkspace(sandbox)}`);
		steps.push(install(pm, sandbox));
		steps.push(`resolve:${checkResolution(sandbox)}`);
		steps.push(`build:${checkBuild(sandbox)}`);
		steps.push(`tsserver:${await checkTsserver(sandbox)}`);
		results.push([pm, true, steps.join(' · ')]);
		console.log(`  ✅ ${pm}`);
	} catch (err) {
		results.push([pm, false, `${steps.join(' · ')} || ${err?.message ?? err}`]);
		console.log(`  ❌ ${pm} — ${err?.message ?? err}`);
	}
}

console.log('\n=== summary ===');
let allOk = true;
for (const [pm, ok, detail] of results) {
	console.log(`  ${ok ? '✅' : '❌'} ${pm}: ${detail}`);
	if (!ok) allOk = false;
}
console.log(
	allOk
		? '\n✅ E2E OK — plugin works through a real tsserver on every manager'
		: '\n❌ E2E FAILED',
);
process.exit(allOk ? 0 : 1);