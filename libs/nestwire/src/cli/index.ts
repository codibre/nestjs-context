#!/usr/bin/env node
/**
 * nestwire CLI — the build-time face of the DI checker.
 *
 * tsserver plugins only run inside the editor's language service: the `tsc`
 * CLI ignores `compilerOptions.plugins` (a TypeScript limitation, not a
 * nestwire one). This entry point closes that gap for builds and CI: it runs
 * the very same engine the plugin runs, over the project's tsconfig, and
 * exits non-zero when the wiring would fail Nest's bootstrap.
 */
import { checkProject } from './check';

const USAGE = `Usage: nestwire [project]

Checks a TypeScript project for NestJS DI wiring errors — the same errors the
nestwire tsserver plugin reports in your editor — and exits non-zero when any
are found.

Arguments:
  project              Project directory (containing tsconfig.json) or a
                       tsconfig file. Defaults to the current directory.

Options:
  -h, --help           Show this help.

Exit codes:
  0                    No DI errors found.
  1                    DI errors found — one tsc-style line per error.
  2                    Usage or environment error.`;

/** Runs the CLI; returns the process exit code. */
export function main(argv: string[]): number {
	let target: string | undefined;
	for (const arg of argv) {
		if (arg === '-h' || arg === '--help') {
			console.log(USAGE);
			return 0;
		}
		if (arg.startsWith('-')) {
			console.error(`nestwire: unknown option "${arg}"\n\n${USAGE}`);
			return 2;
		}
		if (target !== undefined) {
			console.error(`nestwire: unexpected argument "${arg}"\n\n${USAGE}`);
			return 2;
		}
		target = arg;
	}

	const outcome = checkProject(target ?? process.cwd());
	if (outcome.error) {
		console.error(`nestwire: ${outcome.error}`);
		return 2;
	}

	for (const diagnostic of outcome.diagnostics) {
		console.log(
			`${diagnostic.file}(${diagnostic.line},${diagnostic.column}): ` +
				`error TS${diagnostic.code}: ${diagnostic.message}`,
		);
	}
	if (outcome.diagnostics.length > 0) {
		console.log(`\nnestwire: ${outcome.diagnostics.length} DI error(s) found.`);
		return 1;
	}
	console.log('nestwire: no DI errors found.');
	return 0;
}

if (require.main === module) {
	process.exitCode = main(process.argv.slice(2));
}
