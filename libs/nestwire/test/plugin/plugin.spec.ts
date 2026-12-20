import * as path from 'node:path';
import * as ts from 'typescript';
import { computeDiagnostics } from '../../src/plugin/diagnostics';

const pluginInit: (modules: { typescript: typeof ts }) => {
	create: (info: unknown) => Record<string, unknown>;
} = require('../../src/plugin');

const fixturesDir = path.join(__dirname, 'fixtures');
const fixture = (name: string): string => path.join(fixturesDir, name);

const compilerOptions: ts.CompilerOptions = {
	noEmit: true,
	target: ts.ScriptTarget.Latest,
	module: ts.ModuleKind.CommonJS,
	experimentalDecorators: true,
};

function programFor(file: string): ts.Program {
	return ts.createProgram([file], compilerOptions);
}

function diagsFor(file: string): ts.Diagnostic[] {
	const program = programFor(file);
	const sf = program.getSourceFile(file);
	if (!sf) throw new Error(`source file not found: ${file}`);
	return computeDiagnostics(ts, program, sf) as ts.Diagnostic[];
}

function firstMessage(diags: ts.Diagnostic[]): string {
	const first = diags[0];
	return first ? String(first.messageText) : '';
}

describe('nestwire tsserver plugin (ts6 flavor)', () => {
	test('resolvable deps (class + @Inject token + @Optional) → no diagnostics', () => {
		expect(diagsFor(fixture('good.module.ts'))).toHaveLength(0);
	});

	test('unprovided class dep → one diagnostic naming it', () => {
		const diags = diagsFor(fixture('bad.module.ts'));
		expect(diags).toHaveLength(1);
		expect(firstMessage(diags)).toContain('Clock');
		expect(diags[0]?.source).toBe('nestwire');
	});

	test('bare interface params → unresolvable (Nest parity)', () => {
		// NestJS erases interfaces at runtime → no token → bootstrap fails.
		const diags = diagsFor(fixture('bare-interface.module.ts'));
		expect(diags).toHaveLength(2);
		expect(firstMessage(diags)).toContain('AppConfig');
	});

	test('@Inject token not provided → diagnostic naming the token', () => {
		const diags = diagsFor(fixture('inject-missing.module.ts'));
		expect(diags).toHaveLength(1);
		expect(firstMessage(diags)).toContain('MISSING_TOKEN');
	});

	test('property injection with unprovided token → diagnostic', () => {
		const diags = diagsFor(fixture('property.module.ts'));
		expect(diags).toHaveLength(1);
		expect(firstMessage(diags)).toContain('PROP_TOKEN');
	});

	test('dep exported by an imported module → no diagnostics', () => {
		expect(diagsFor(fixture('cross.module.ts'))).toHaveLength(0);
	});

	test('dep available through a recursively re-exported module → no diagnostics', () => {
		expect(diagsFor(fixture('cross2.module.ts'))).toHaveLength(0);
	});

	test('useClass constructor + useFactory inject deps are validated', () => {
		const diags = diagsFor(fixture('descriptor.module.ts'));
		expect(diags).toHaveLength(2);
	});

	test('plugin entry loads and appends diagnostics through the LS proxy', () => {
		const file = fixture('bad.module.ts');
		const program = programFor(file);
		const mockLanguageService = {
			getProgram: () => program,
			getSemanticDiagnostics: () => [] as ts.Diagnostic[],
		};
		const plugin = pluginInit({ typescript: ts });
		const proxy = plugin.create({ languageService: mockLanguageService });
		const getSemanticDiagnostics = proxy.getSemanticDiagnostics as (
			f: string,
		) => ts.Diagnostic[];
		const diags = getSemanticDiagnostics(file);
		expect(diags).toHaveLength(1);
	});
});
