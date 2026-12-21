/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return --
 * The TypeScript API is loaded dynamically from the checked project (any
 * installed version, untyped boundary — same pattern as src/analyzer/ts6.ts),
 * so every API/node access crosses this intentional dynamic boundary. Runtime
 * shape is validated by tests.
 */
import fs from 'node:fs';
import path from 'node:path';
import { projectRequire } from '../analyzer/detect';
import { computeDiagnostics } from '../plugin/diagnostics';

/** One DI error, positioned and ready to be printed tsc-style. */
export interface CheckDiagnostic {
	/** File name, relative to the tsconfig directory. */
	file: string;
	/** 1-based line. */
	line: number;
	/** 1-based column. */
	column: number;
	/** Diagnostic code — nestwire DI errors are 6130. */
	code: number;
	/** Full human-readable message (already `nestwire:`-prefixed). */
	message: string;
}

/** Result of one project check. */
export interface CheckOutcome {
	/** DI errors found — empty when the project is clean. */
	diagnostics: CheckDiagnostic[];
	/**
	 * Setup or usage error (unreadable config, unsupported TypeScript, ...).
	 * When present the check never ran; `diagnostics` is empty.
	 */
	error?: string;
}

/** Flattens a `ts.Diagnostic` message text (string or message chain). */
function messageOf(ts: any, diagnostic: any): string {
	const text = diagnostic?.messageText;
	if (typeof text === 'string') return text;
	if (text && typeof text === 'object') {
		let out = typeof text.messageText === 'string' ? text.messageText : '';
		const chain: any[] = Array.isArray(text.next) ? text.next : [];
		for (const part of chain) out += messageOf(ts, part);
		return out;
	}
	return text === undefined || text === null ? '' : String(text);
}

/**
 * Runs the DI engine — the very one the tsserver plugin runs in the editor —
 * over every non-declaration file of a program.
 */
export function collectProjectDiagnostics(ts: any, program: any): any[] {
	const found: any[] = [];
	for (const sourceFile of program.getSourceFiles()) {
		if (sourceFile.isDeclarationFile) continue;
		for (const diagnostic of computeDiagnostics(ts, program, sourceFile)) {
			found.push(diagnostic);
		}
	}
	return found;
}

/** Shapes one raw engine diagnostic into a printable, file-relative record. */
export function toCheckDiagnostic(
	ts: any,
	diagnostic: any,
	baseDir: string,
): CheckDiagnostic {
	let line = 1;
	let column = 1;
	try {
		const position = diagnostic.file.getLineAndCharacterOfPosition(
			diagnostic.start,
		);
		line = position.line + 1;
		column = position.character + 1;
	} catch {
		/* keep the top-of-file fallback */
	}
	const fileName: string = diagnostic.file.fileName;
	const relative = path.relative(baseDir, fileName);
	return {
		file: relative !== '' && !relative.startsWith('..') ? relative : fileName,
		line,
		column,
		code: diagnostic.code,
		message: messageOf(ts, diagnostic),
	};
}

/** Resolves the tsconfig to check: a directory (its tsconfig.json) or a file. */
function resolveConfigPath(target: string): {
	configPath?: string;
	error?: string;
} {
	const absolute = path.resolve(target);
	if (!fs.existsSync(absolute)) {
		return { error: `path not found: ${absolute}` };
	}
	if (fs.statSync(absolute).isDirectory()) {
		const candidate = path.join(absolute, 'tsconfig.json');
		return fs.existsSync(candidate)
			? { configPath: candidate }
			: { error: `no tsconfig.json found in ${absolute}` };
	}
	return { configPath: absolute };
}

/**
 * Checks one TypeScript project for NestJS DI wiring errors: loads the
 * project's OWN TypeScript, builds the program from its tsconfig, and runs the
 * same engine the tsserver plugin runs — so a project that would fail Nest's
 * bootstrap fails here too, at build time.
 *
 * @param target project directory (containing `tsconfig.json`) or a tsconfig
 * file — defaults to the current directory
 */
export function checkProject(target: string = process.cwd()): CheckOutcome {
	const resolved = resolveConfigPath(target);
	if (resolved.error || !resolved.configPath) {
		return {
			diagnostics: [],
			error: resolved.error ?? `tsconfig not found: ${target}`,
		};
	}
	const configPath = resolved.configPath;
	const projectDir = path.dirname(configPath);

	let ts: any;
	try {
		ts = projectRequire(projectDir)('typescript');
	} catch {
		return {
			diagnostics: [],
			error: `could not load TypeScript from ${projectDir} — is it installed?`,
		};
	}
	if (typeof ts?.createProgram !== 'function') {
		return {
			diagnostics: [],
			error:
				'the checked project uses TypeScript 7 (tsgo): its native API does not ' +
				'expose the checker the DI engine uses yet — run nestwire against a ' +
				'TypeScript <= 6 project',
		};
	}

	const read = ts.readConfigFile(configPath, ts.sys.readFile);
	if (read.error) {
		return {
			diagnostics: [],
			error: `cannot read ${configPath}: ${messageOf(ts, read.error)}`,
		};
	}
	const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, projectDir);
	if (parsed.errors && parsed.errors.length > 0) {
		return {
			diagnostics: [],
			error: `invalid tsconfig ${configPath}: ${parsed.errors
				.map((diagnostic: any) => messageOf(ts, diagnostic))
				.join('; ')}`,
		};
	}
	if (!parsed.fileNames || parsed.fileNames.length === 0) {
		return {
			diagnostics: [],
			error: `no input files — check "include"/"files" in ${configPath}`,
		};
	}

	const program = ts.createProgram(parsed.fileNames, {
		...parsed.options,
		noEmit: true,
	});
	const diagnostics = collectProjectDiagnostics(ts, program)
		.map((diagnostic: any) => toCheckDiagnostic(ts, diagnostic, projectDir))
		.sort(
			(a: CheckDiagnostic, b: CheckDiagnostic) =>
				a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column,
		);
	return { diagnostics };
}
