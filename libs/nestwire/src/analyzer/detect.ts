import { createRequire } from 'node:module';
import path from 'node:path';

/** TypeScript major version that introduced the native client/protocol API. */
const TS7_MAJOR = 7;

/**
 * Which TypeScript API flavor the analyzer should use.
 *
 * - `ts7`: TypeScript >= 7. The compiler API moved off the main export (only
 *   `version` remains there) into `typescript/sync` + `typescript/ast`; the JS
 *   side is a client talking to the native compiler over a protocol.
 * - `ts6`: TypeScript <= 6. The traditional in-process API lives on the main
 *   export (`createSourceFile`, etc.).
 */
export type TsFlavor = 'ts7' | 'ts6';

/**
 * Creates a `require` bound to the analyzed project's module resolution, so
 * `typescript` (and its subpaths) resolve to the project's own installed copy
 * rather than the analyzer's.
 */
export function projectRequire(projectDir?: string): NodeRequire {
	const base = path.join(
		projectDir ?? process.cwd(),
		'__nestjs_type_di_analyzer__.js',
	);
	return createRequire(base);
}

/** Reads the installed TypeScript version from the project (empty if absent). */
export function installedTsVersion(projectDir?: string): string {
	try {
		const ts = projectRequire(projectDir)('typescript') as
			| { version?: string }
			| undefined;
		const version = ts?.version;
		return typeof version === 'string' ? version : '';
	} catch {
		return '';
	}
}

/**
 * Reports which flavor to use for the project's installed TypeScript.
 * TypeScript 7 is detected by major version >= 7; anything else (including an
 * unresolvable TypeScript) falls back to `ts6`.
 */
export function detectTsFlavor(projectDir?: string): TsFlavor {
	const version = installedTsVersion(projectDir);
	const major = parseInt(version.split('.')[0] ?? '', 10);
	return Number.isFinite(major) && major >= TS7_MAJOR ? 'ts7' : 'ts6';
}
