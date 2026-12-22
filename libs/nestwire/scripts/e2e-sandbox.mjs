/**
 * Shared scaffolding for the nestwire e2e suites (scripts/e2e-*.mjs):
 * package-manager installers, the standalone-sandbox guard, manager
 * selection (E2E_PM) and the per-manager runner + summary. Each suite keeps
 * its own sandbox project definition and checks; everything generic lives
 * here so the suites stay small and identical by construction.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const INSTALLERS = {
	npm: {
		cmd: 'npm',
		args: ['install', '--no-audit', '--no-fund', '--loglevel=error'],
		env: {},
	},
	pnpm: { cmd: 'pnpm', args: ['install'], env: {} },
	yarn: {
		cmd: 'yarn',
		args: ['install', '--non-interactive', '--silent'],
		env: { COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' },
	},
};

/** Walks up from the sandbox asserting no workspace config would adopt it. */
export function checkNotInWorkspace(sandbox) {
	let dir = sandbox;
	for (;;) {
		const pnpmWs = path.join(dir, 'pnpm-workspace.yaml');
		if (fs.existsSync(pnpmWs)) {
			throw new Error(
				`sandbox would join a pnpm workspace: ${pnpmWs}`,
			);
		}
		const pkg = path.join(dir, 'package.json');
		if (fs.existsSync(pkg)) {
			const json = JSON.parse(fs.readFileSync(pkg, 'utf8'));
			if (json.workspaces) {
				throw new Error(
					`sandbox would join a workspace: ${pkg} has "workspaces"`,
				);
			}
		}
		const parent = path.dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return 'standalone';
}

export function install(pm, sandbox, debug = false) {
	const { cmd, args, env } = INSTALLERS[pm];
	execFileSync(cmd, args, {
		cwd: sandbox,
		stdio: debug ? 'inherit' : 'pipe',
		timeout: 300000,
		env: { ...process.env, ...env },
	});
	return `${cmd} ok`;
}

/** E2E_PM selects a subset of managers; the default list applies otherwise. */
export function selectManagers(defaults) {
	return process.env.E2E_PM
		? process.env.E2E_PM.split(',').map((s) => s.trim())
		: (defaults ?? Object.keys(INSTALLERS));
}

/**
 * Runs `worker(sandbox, pm, steps)` per selected manager, collecting the
 * step labels each suite pushes, then prints the standard summary and exits
 * 0 (all green) or 1 (any failure).
 */
export async function runSuite({
	libDir,
	base,
	sandboxPrefix,
	defaults,
	okMessage,
	failMessage,
	worker,
}) {
	const selected = selectManagers(defaults);
	console.log(`lib:      ${libDir}`);
	console.log(`sandbox:  ${base}/<manager>`);
	console.log(`managers: ${selected.join(', ')}\n`);

	const results = [];
	for (const pm of selected) {
		if (!INSTALLERS[pm]) {
			results.push([pm, false, `unknown manager "${pm}"`]);
			console.log(`  ❌ ${pm} — unknown manager`);
			continue;
		}
		const sandbox = path.join(base, `${sandboxPrefix}-${pm}`);
		const steps = [];
		try {
			await worker(sandbox, pm, steps);
			results.push([pm, true, steps.join(' · ')]);
			console.log(`  ✅ ${pm}`);
		} catch (err) {
			results.push([
				pm,
				false,
				`${steps.join(' · ')} || ${err?.message ?? err}`,
			]);
			console.log(`  ❌ ${pm} — ${err?.message ?? err}`);
		}
	}

	console.log('\n=== summary ===');
	let allOk = true;
	for (const [pm, ok, detail] of results) {
		console.log(`  ${ok ? '✅' : '❌'} ${pm}: ${detail}`);
		if (!ok) allOk = false;
	}
	console.log(allOk ? `\n✅ ${okMessage}` : `\n❌ ${failMessage}`);
	process.exit(allOk ? 0 : 1);
}