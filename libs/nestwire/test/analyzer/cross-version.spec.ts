import { execSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { detectTsFlavor, installedTsVersion } from '../../src/analyzer/detect';
import { analyzeModuleDiWithTs6 } from '../../src/analyzer/ts6';
import type { ModuleDiAnalysis } from '../../src/analyzer/types';

const specRequire = createRequire(__filename);
const FIXTURE = path.join(__dirname, 'fixtures', 'sample.module.ts');

// The latest TS 6 is provisioned into a stable cache dir OUTSIDE the repo
// (os.tmpdir): pnpm-workspace globs `libs/**`, so a fixture package.json under
// libs/ would become a workspace package, and a `typescript6` devDependency
// would shadow the lib's own `tsc` bin (breaking `typecheck`). Provisioning in
// tmpdir avoids both. npm's cache makes the one-time install fast; later runs
// skip it entirely.
const TS6_VERSION = '6.0.3';
const TS6_CACHE_DIR = path.join(tmpdir(), 'nestwire-ts6-cache');

/** Resolves a TypeScript package's root directory (where its package.json lives). */
function tsPackageRoot(pkg: string): string {
	let dir = path.dirname(specRequire.resolve(pkg));
	while (!existsSync(path.join(dir, 'package.json'))) {
		dir = path.dirname(dir);
	}
	return dir;
}

/** Ensures typescript@TS6_VERSION is installed in the tmp cache; returns its package root. */
function provisionTs6PackageRoot(): string {
	const pkgRoot = path.join(TS6_CACHE_DIR, 'node_modules', 'typescript');
	if (!existsSync(path.join(pkgRoot, 'package.json'))) {
		mkdirSync(TS6_CACHE_DIR, { recursive: true });
		const pkgJson = path.join(TS6_CACHE_DIR, 'package.json');
		if (!existsSync(pkgJson)) {
			writeFileSync(
				pkgJson,
				JSON.stringify({
					name: 'nestwire-ts6-cache',
					private: true,
					version: '0.0.0',
				}),
			);
		}
		execSync(
			`npm install typescript@${TS6_VERSION} --no-audit --no-fund --ignore-scripts --loglevel=error`,
			{
				cwd: TS6_CACHE_DIR,
				stdio: 'ignore',
			},
		);
	}
	return pkgRoot;
}

/**
 * Creates a throwaway project directory whose `node_modules/typescript` is a
 * symlink to `tsPkgRoot`. The analyzer resolves TypeScript from `projectDir`,
 * so this is how we point it at a specific TypeScript version.
 */
function makeProjectDirWithTs(tsPkgRoot: string): string {
	const dir = mkdtempSync(path.join(tmpdir(), 'nestwire-xversion-'));
	mkdirSync(path.join(dir, 'node_modules'), { recursive: true });
	symlinkSync(tsPkgRoot, path.join(dir, 'node_modules', 'typescript'), 'dir');
	return dir;
}

/** Flattens the analysis to a stable, comparable structure. */
function classify(analyses: ModuleDiAnalysis[]) {
	return analyses.map((m) => ({
		moduleClass: m.moduleClass,
		providers: m.providers.map((p) => ({
			provider: p.provider,
			params: p.params.map((x) => ({
				name: x.name,
				typeText: x.typeText,
				verdict: x.verdict,
				reason: x.reason,
			})),
		})),
	}));
}

describe('analyzer — ts6 flavor across the latest TS 5 and TS 6', () => {
	let ts5Dir: string;
	let ts6Dir: string;

	beforeAll(() => {
		ts5Dir = makeProjectDirWithTs(tsPackageRoot('typescript'));
		ts6Dir = makeProjectDirWithTs(provisionTs6PackageRoot());
	});

	afterAll(() => {
		rmSync(ts5Dir, { recursive: true, force: true });
		rmSync(ts6Dir, { recursive: true, force: true });
	});

	it('resolves the ts6 flavor on both a TS 5 and a TS 6 project', () => {
		expect(installedTsVersion(ts5Dir)).toMatch(/^5\./);
		expect(detectTsFlavor(ts5Dir)).toBe('ts6');
		expect(installedTsVersion(ts6Dir)).toMatch(/^6\./);
		expect(detectTsFlavor(ts6Dir)).toBe('ts6');
	});

	it('auto-ignores interface params and requires class params', () => {
		const analyses = analyzeModuleDiWithTs6(FIXTURE, ts6Dir);
		expect(analyses).toHaveLength(1);
		const analysis = analyses[0];
		expect(analysis?.moduleClass).toBe('SampleModule');
		const repo = analysis?.providers.find((p) => p.provider === 'Repo');
		expect(repo).toBeDefined();
		const params = new Map(repo?.params.map((x) => [x.name, x]));
		expect(params.get('db')).toMatchObject({
			verdict: 'injectable',
			reason: 'class',
		});
		expect(params.get('clock')).toMatchObject({
			verdict: 'injectable',
			reason: 'class',
		});
		expect(params.get('cfg')).toMatchObject({
			verdict: 'ignored',
			reason: 'interface',
		});
		expect(params.get('retries')).toMatchObject({
			verdict: 'ignored',
			reason: 'interface',
		});
	});

	it('produces identical classification on TS 5 and TS 6', () => {
		const onTs5 = classify(analyzeModuleDiWithTs6(FIXTURE, ts5Dir));
		const onTs6 = classify(analyzeModuleDiWithTs6(FIXTURE, ts6Dir));
		expect(onTs6).toEqual(onTs5);
		expect(onTs6).toEqual([
			{
				moduleClass: 'SampleModule',
				providers: [
					{
						provider: 'Repo',
						params: [
							{
								name: 'db',
								typeText: 'DbClient',
								verdict: 'injectable',
								reason: 'class',
							},
							{
								name: 'cfg',
								typeText: 'AppConfig',
								verdict: 'ignored',
								reason: 'interface',
							},
							{
								name: 'clock',
								typeText: 'Clock',
								verdict: 'injectable',
								reason: 'class',
							},
							{
								name: 'retries',
								typeText: 'RetryOptions',
								verdict: 'ignored',
								reason: 'interface',
							},
						],
					},
				],
			},
		]);
	});
});
