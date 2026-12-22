import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as ts from 'typescript';
import {
	checkProject,
	collectProjectDiagnostics,
	toCheckDiagnostic,
} from '../../src/cli/check';

const fixturesDir = path.join(__dirname, 'fixtures');
const fixture = (name: string): string => path.join(fixturesDir, name);

describe('nestwire CLI core (checkProject)', () => {
	test('a project whose providers cannot resolve fails with the missing dependency', () => {
		const outcome = checkProject(fixture('bad-project'));
		expect(outcome.error).toBeUndefined();
		expect(outcome.diagnostics).toHaveLength(1);
		const [diagnostic] = outcome.diagnostics;
		expect(diagnostic?.file).toBe('bad.module.ts');
		expect(diagnostic?.code).toBe(6130);
		expect(diagnostic?.message).toContain('Clock');
		expect(diagnostic?.line).toBeGreaterThan(0);
		expect(diagnostic?.column).toBeGreaterThan(0);
	});

	test('a resolvable project is clean', () => {
		const outcome = checkProject(fixture('good-project'));
		expect(outcome.error).toBeUndefined();
		expect(outcome.diagnostics).toHaveLength(0);
	});

	test('a tsconfig file path works as well as its directory', () => {
		const outcome = checkProject(
			path.join(fixture('bad-project'), 'tsconfig.json'),
		);
		expect(outcome.error).toBeUndefined();
		expect(outcome.diagnostics).toHaveLength(1);
	});

	test('a missing path is a setup error, not a crash', () => {
		const outcome = checkProject(path.join(fixturesDir, 'does-not-exist'));
		expect(outcome.diagnostics).toHaveLength(0);
		expect(outcome.error).toContain('path not found');
	});

	test('a directory without tsconfig.json is a setup error', () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nestwire-cli-'));
		try {
			const outcome = checkProject(dir);
			expect(outcome.diagnostics).toHaveLength(0);
			expect(outcome.error).toContain('no tsconfig.json');
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});

	test('collectProjectDiagnostics feeds the CLI core the same verdict as the plugin engine', () => {
		const file = path.join(
			__dirname,
			'..',
			'plugin',
			'fixtures',
			'bad.module.ts',
		);
		const program = ts.createProgram([file], {
			noEmit: true,
			target: ts.ScriptTarget.Latest,
			module: ts.ModuleKind.CommonJS,
			experimentalDecorators: true,
		});
		const raw = collectProjectDiagnostics(ts, program);
		expect(raw).toHaveLength(1);
		const shaped = toCheckDiagnostic(ts, raw[0], path.dirname(file));
		expect(shaped.code).toBe(6130);
		expect(shaped.message).toContain('Clock');
		expect(shaped.file).toBe('bad.module.ts');
	});
});
