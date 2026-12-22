import * as ts from 'typescript';
import { nestCliBefore } from '../../src/plugin/nest-cli';
import { fixture, programFor } from './helpers';

// The package entry is a hybrid: tsserver calls it as init(modules); the Nest
// CLI reads the attached `before` hook. Both contracts are pinned here.
const pluginEntry = require('../../src/plugin') as {
	(modules: { typescript: typeof ts }): { create: (info: unknown) => unknown };
	before: typeof nestCliBefore;
};

describe('nestwire Nest CLI plugin hook (nest-cli.json compilerOptions.plugins)', () => {
	test('the package entry keeps the tsserver contract AND exposes the Nest CLI hook', () => {
		// tsserver surface: init(modules) → { create }
		expect(typeof pluginEntry).toBe('function');
		const plugin = pluginEntry({ typescript: ts });
		expect(typeof plugin.create).toBe('function');
		// Nest CLI surface: NestCompilerPlugin.before
		expect(pluginEntry.before).toBe(nestCliBefore);
	});

	test('wrapping getGlobalDiagnostics injects the missing-dependency diagnostic', () => {
		const program = programFor(fixture('bad.module.ts'));
		const transformerFactory = nestCliBefore({}, program);
		expect(typeof transformerFactory).toBe('function');

		const diagnostics = program.getGlobalDiagnostics() as ts.Diagnostic[];
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0]?.code).toBe(6130);
		expect(String(diagnostics[0]?.messageText)).toContain('Clock');
		expect(diagnostics[0]?.source).toBe('nestwire');
	});

	test('a resolvable project stays silent', () => {
		const program = programFor(fixture('good.module.ts'));
		nestCliBefore({}, program);
		const diagnostics = program.getGlobalDiagnostics() as ts.Diagnostic[];
		expect(diagnostics).toHaveLength(0);
	});

	test('the returned transformer is the identity (nestwire transforms nothing)', () => {
		const program = programFor(fixture('good.module.ts'));
		const transformerFactory = nestCliBefore({}, program);
		const transformer = transformerFactory({}) as (
			sf: ts.SourceFile,
		) => ts.SourceFile;
		const sourceFile = program.getSourceFiles()[0]!;
		expect(transformer(sourceFile)).toBe(sourceFile);
	});

	test('a second pass over the same program never double-injects (watch rebuilds)', () => {
		const program = programFor(fixture('bad.module.ts'));
		nestCliBefore({}, program);
		nestCliBefore({}, program);
		const diagnostics = program.getGlobalDiagnostics() as ts.Diagnostic[];
		expect(diagnostics).toHaveLength(1);
	});

	test('prior global diagnostics are preserved, not replaced', () => {
		const program = programFor(fixture('bad.module.ts')) as any;
		const fake: ts.Diagnostic = {
			category: ts.DiagnosticCategory.Warning,
			code: 9999,
			file: undefined,
			start: 0,
			length: 0,
			messageText: 'pre-existing global diagnostic',
		};
		program.getGlobalDiagnostics = () => [fake];
		nestCliBefore({}, program);
		const diagnostics = program.getGlobalDiagnostics() as ts.Diagnostic[];
		expect(diagnostics).toHaveLength(2);
		expect(diagnostics[0]?.messageText).toBe('pre-existing global diagnostic');
		expect(String(diagnostics[1]?.messageText)).toContain('Clock');
	});

	test('a program without getGlobalDiagnostics is a no-op, not a crash', () => {
		const transformerFactory = nestCliBefore({}, {});
		expect(typeof transformerFactory).toBe('function');
	});

	test('an engine crash stays silent — a checker must never break the build', () => {
		const warn = jest
			.spyOn(console, 'warn')
			.mockImplementation(() => undefined);
		try {
			const program = {
				getGlobalDiagnostics: () => [] as unknown[],
				getSourceFiles: () => {
					throw new Error('boom');
				},
			};
			nestCliBefore({}, program);
			const diagnostics = (program as any).getGlobalDiagnostics();
			expect(diagnostics).toHaveLength(0);
			expect(warn).toHaveBeenCalledTimes(1);
		} finally {
			warn.mockRestore();
		}
	});
});
