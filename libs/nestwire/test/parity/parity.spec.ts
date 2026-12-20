import 'reflect-metadata';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import { computeDiagnostics } from '../../src/plugin/diagnostics';

const { NestFactory } = require('@nestjs/core');

const fixturesDir = path.join(__dirname, 'fixtures');

const compilerOptions: ts.CompilerOptions = {
	noEmit: true,
	target: ts.ScriptTarget.Latest,
	module: ts.ModuleKind.CommonJS,
	experimentalDecorators: true,
	emitDecoratorMetadata: true,
};

/** Nest verdict: did the module bootstrap? `error` = the full failure message. */
async function nestVerdict(
	mod: unknown,
): Promise<{ ok: boolean; error: string }> {
	try {
		// abortOnError:false turns Nest's default process.exit(1) teardown into a
		// rethrow, so the failure is catchable here instead of killing jest.
		const ctx = await NestFactory.createApplicationContext(mod, {
			abortOnError: false,
			logger: false,
		});
		await ctx.close();
		return { ok: true, error: '' };
	} catch (e) {
		return { ok: false, error: (e as Error).message };
	}
}

/** Plugin verdict: one entry per diagnostic message (empty = silent). */
function pluginVerdict(file: string): string[] {
	const program = ts.createProgram([file], compilerOptions);
	const sf = program.getSourceFile(file);
	if (!sf) throw new Error(`source file not found: ${file}`);
	const diags = computeDiagnostics(ts, program, sf) as ts.Diagnostic[];
	return diags.map((d) => String(d.messageText));
}

// ---------------------------------------------------------------------------
// Error-content extraction
// ---------------------------------------------------------------------------
// Both errors are free-form strings, so we pull the two facts that must agree
// for the diagnostics to be "equivalent": WHICH provider failed to construct,
// and WHICH dependency it failed on.

/** Nest names the provider it could not build: "...dependencies of the X ...". */
function nestProvider(msg: string): string | undefined {
	const m = /resolve dependencies of the ([A-Za-z_$][\w$]*)/.exec(msg);
	return m?.[1];
}

/**
 * The provider named by a nestwire diagnostic:
 * - pushMissing:      "dependency 'X' required by 'PROVIDER' is not provided"
 * - pushUnresolvable: "nestwire: 'PROVIDER' depends on 'X', which ..."
 */
function pluginProvider(msg: string): string | undefined {
	const missing = /required by '([^']+)'/.exec(msg);
	if (missing) return missing[1];
	const unresolvable = /'([^']+)' depends on '/.exec(msg);
	return unresolvable?.[1];
}

/**
 * The dependency symbol named by a nestwire diagnostic:
 * - pushMissing:      "dependency 'SYMBOL' required by ..."
 * - pushUnresolvable: "depends on 'SYMBOL', which ..."
 */
function pluginSymbol(msg: string): string | undefined {
	const missing = /dependency '([^']+)'/.exec(msg);
	if (missing) return missing[1];
	const unresolvable = /depends on '([^']+)', which/.exec(msg);
	return unresolvable?.[1];
}

/**
 * Does Nest's error corroborate the dependency symbol the plugin named?
 *
 * - Nest could not name it at all (erased type — bare interface, `any`, object
 *   literal — so it only says "the argument at index [N]"): the plugin naming
 *   the static type is strictly more information, i.e. agreement, not a
 *   divergence.
 * - Otherwise Nest named it (a class, an `@Inject` token, a primitive
 *   constructor, or a property's token among its suggestions): the plugin must
 *   name the same symbol. Case-insensitive on purpose — Nest capitalises
 *   primitive constructors (`String`, `Number`) while we report the type
 *   (`string`, `number`).
 */
function nestNamesTheSymbol(symbol: string, nestMsg: string): boolean {
	if (/the argument at index \[\d+\]/.test(nestMsg)) return true;
	const esc = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`\\b${esc}\\b`, 'i').test(nestMsg);
}

const fixtures = fs
	.readdirSync(fixturesDir)
	.filter((f) => f.endsWith('.ts'))
	.sort();

describe('parity: nestwire plugin ⟺ NestJS bootstrap (source of truth)', () => {
	test.each(fixtures)('%s', async (file) => {
		const full = path.join(fixturesDir, file);

		const { AppModule } = require(full);
		const nest = await nestVerdict(AppModule);
		const pluginMsgs = pluginVerdict(full);
		const pluginSilent = pluginMsgs.length === 0;

		// 1) Boolean parity — the plugin speaks exactly when Nest fails.
		if (nest.ok !== pluginSilent) {
			throw new Error(
				`PARITY MISMATCH (fails-or-not) — ${file}\n` +
					`  NestJS bootstrap: ${nest.ok ? 'OK' : `FAILS → ${nest.error}`}\n` +
					`  nestwire plugin:  ${pluginSilent ? 'silent' : `reports → ${pluginMsgs.join(' | ')}`}`,
			);
		}
		expect(pluginSilent).toBe(nest.ok);

		// Both fine → nothing else to compare.
		if (nest.ok || pluginSilent) return;

		// 2) Error-content parity — same provider, same dependency.
		const msg = pluginMsgs[0];
		if (msg === undefined) return; // unreachable: pluginSilent ⇒ ≥1 diagnostic
		const np = nestProvider(nest.error);
		const pp = pluginProvider(msg);
		if (!np || !pp || np !== pp) {
			throw new Error(
				`PARITY MISMATCH (provider) — ${file}\n` +
					`  NestJS provider:   ${np ?? '(not parsed)'}\n` +
					`  nestwire provider:  ${pp ?? '(not parsed)'}\n` +
					`  NestJS error: ${nest.error}\n` +
					`  nestwire error: ${msg}`,
			);
		}

		const ps = pluginSymbol(msg);
		if (!ps || !nestNamesTheSymbol(ps, nest.error)) {
			throw new Error(
				`PARITY MISMATCH (dependency symbol) — ${file}\n` +
					`  nestwire symbol: ${ps ?? '(not parsed)'}\n` +
					`  NestJS error: ${nest.error}\n` +
					`  nestwire error: ${msg}`,
			);
		}
	});
});
