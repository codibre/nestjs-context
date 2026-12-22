/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return --
 * The Nest CLI hands the hook an untyped `ts.Program` from the consumer's own
 * TypeScript (dynamic, untyped boundary — same pattern as src/analyzer/ts6.ts
 * and src/plugin/diagnostics.ts), so every API/node access crosses this
 * intentional dynamic boundary. Runtime shape is validated by tests.
 */
import { projectRequire } from '../analyzer/detect';
import { computeDiagnostics } from './diagnostics';

/**
 * Marks a program whose `getGlobalDiagnostics` was already wrapped, so a
 * second pass through the hook (watch rebuilds) never double-injects.
 */
const WRAPPED = '__nestwireNestCliWrapped__';

/**
 * Loads the TypeScript instance the consumer project runs — the same one the
 * Nest CLI itself resolved for the program (both resolve `typescript` from
 * the cwd), so enum values and node shapes cannot diverge. Returns undefined
 * when no usable traditional API is installed (the engine needs the checker).
 */
function loadTs(): any | undefined {
	try {
		const ts = projectRequire(process.cwd())('typescript');
		if (typeof ts?.createProgram !== 'function') return undefined;
		return ts;
	} catch {
		return undefined;
	}
}

/** Runs the DI engine over every non-declaration file of the program. */
function nestwireDiagnostics(ts: any, program: any): any[] {
	const mine: any[] = [];
	for (const sourceFile of program.getSourceFiles()) {
		if (sourceFile.isDeclarationFile) continue;
		mine.push(...computeDiagnostics(ts, program, sourceFile));
	}
	return mine;
}

/**
 * Nest CLI compiler-plugin hook (`nest-cli.json` → `compilerOptions.plugins`).
 *
 * The Nest CLI invokes every plugin's `before` as `before(options, program)`
 * with the real `ts.Program` it is about to emit. The builder program forwards
 * `getGlobalDiagnostics` to the inner program, and `nest build` fails on
 * everything `getPreEmitDiagnostics` reports — so wrapping that one method
 * injects nestwire's diagnostics into Nest's own reporting channel: native
 * formatting (color, code frame) and the standard "Found N compilation
 * error(s)" failure, no custom output path.
 *
 * The returned transformer is the identity — nestwire transforms nothing; the
 * hook exists for its program side effect. A crashed engine stays silent
 * (warns once): a checker must never break the build, mirroring the tsserver
 * plugin's guard.
 *
 * @param _options plugin options from `nest-cli.json` (none today)
 * @param program the `ts.Program` the Nest CLI is about to emit
 * @returns an identity TypeScript transformer
 */
export function nestCliBefore(_options: unknown, program: any): any {
	if (
		program &&
		typeof program.getGlobalDiagnostics === 'function' &&
		!program[WRAPPED]
	) {
		program[WRAPPED] = true;
		const ts = loadTs();
		if (!ts) {
			console.warn(
				'nestwire: TypeScript could not be loaded for the nest build hook — DI check skipped.',
			);
		} else {
			const original = program.getGlobalDiagnostics;
			let warned = false;
			program.getGlobalDiagnostics = function (...args: any[]): any[] {
				const prior = original.apply(program, args);
				let mine: any[] = [];
				try {
					mine = nestwireDiagnostics(ts, program);
				} catch {
					if (!warned) {
						warned = true;
						console.warn(
							'nestwire: the DI engine crashed during the nest build check — staying silent.',
						);
					}
				}
				return mine.length > 0 ? [...prior, ...mine] : prior;
			};
		}
	}
	// Identity transformer: nestwire changes no emitted code.
	return (_context: any) => (sourceFile: any) => sourceFile;
}
