import * as path from 'node:path';
import * as ts from 'typescript';

/**
 * Shared fixture directory and program builder for the plugin specs — the
 * tsserver plugin and the Nest CLI hook are two hosts over the same engine,
 * so they analyze the same fixtures the same way.
 */
export const fixturesDir = path.join(__dirname, 'fixtures');

export const fixture = (name: string): string => path.join(fixturesDir, name);

export const compilerOptions: ts.CompilerOptions = {
	noEmit: true,
	target: ts.ScriptTarget.Latest,
	module: ts.ModuleKind.CommonJS,
	experimentalDecorators: true,
};

export function programFor(file: string): ts.Program {
	return ts.createProgram([file], compilerOptions);
}
