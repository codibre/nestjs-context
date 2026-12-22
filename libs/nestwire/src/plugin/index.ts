/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return --
 * tsserver injects an untyped `ts` and a loosely-typed PluginCreateInfo; the
 * plugin boundary is dynamic by design (see the TypeScript wiki "Writing a
 * Language Service Plugin"), so every LS/member access crosses this intentional
 * dynamic boundary. Runtime shape is validated by tests.
 */
import { computeDiagnostics } from './diagnostics';
import { nestCliBefore } from './nest-cli';

/**
 * TypeScript Language Service plugin entry point (ts6 flavor).
 *
 * tsserver loads this module and calls the exported factory with the TypeScript
 * instance IT runs (`modules.typescript`) — we must use that instance, never an
 * imported `typescript`, or enum values may diverge across versions. `create`
 * returns a proxy over the real LanguageService whose `getSemanticDiagnostics`
 * is overridden to append nestwire DI diagnostics.
 *
 * Enabled per-project via tsconfig.json:
 *   { "compilerOptions": { "plugins": [{ "name": "nestwire/plugin" }] } }
 *
 * Only loads under the traditional (ts <= 6) tsserver; the ts7 (tsgo) editor
 * does not load plugins, where build-time analysis covers the same ground.
 */
function init(modules: {
	typescript: typeof import('typescript/lib/tsserverlibrary');
}) {
	const ts = modules.typescript;

	function create(info: any) {
		const languageService = info.languageService;
		const proxy: any = Object.create(null);
		for (const key of Object.keys(languageService) as Array<
			keyof typeof languageService
		>) {
			const member = languageService[key];
			proxy[key] =
				typeof member === 'function'
					? (...args: any[]) =>
							(member as Function).apply(languageService, args)
					: member;
		}

		proxy.getSemanticDiagnostics = (fileName: string) => {
			const prior = languageService.getSemanticDiagnostics(fileName);
			const program = languageService.getProgram();
			if (!program) return prior;
			const sourceFile = program.getSourceFile(fileName);
			if (!sourceFile) return prior;
			let mine: any[];
			try {
				mine = computeDiagnostics(ts, program, sourceFile);
			} catch {
				// A plugin must never break the editor's diagnostics.
				mine = [];
			}
			return mine.length > 0 ? [...prior, ...mine] : prior;
		};

		return proxy;
	}

	return { create };
}

/**
 * The package's single plugin entry, serving BOTH compiler surfaces — both
 * resolvers land on the literal path `nestwire/plugin`:
 *
 * - tsserver (IDE): calls the export as `init(modules)` and gets the
 *   LanguageService proxy (the original contract, unchanged);
 * - Nest CLI (`nest-cli.json` → `compilerOptions.plugins`): reads the
 *   `NestCompilerPlugin.before` hook attached below, which injects the same
 *   diagnostics into `nest build`/`nest start` (see ./nest-cli.ts).
 *
 * The extra property is inert for tsserver, and tsserver never calls the hook —
 * one module, one engine, two hosts.
 */
const nestwirePlugin = Object.assign(init, { before: nestCliBefore });

export = nestwirePlugin;
