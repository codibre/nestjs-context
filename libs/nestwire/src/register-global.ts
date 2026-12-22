/**
 * Declares tokens that are available in EVERY module — the compile-time
 * mirror of Nest's global modules, for what the analyzer cannot see into:
 * compiled third-party modules, monorepo-wide providers, or a global you
 * register through a mechanism the engine cannot read.
 *
 * Runtime is a no-op (same philosophy as `dynModule` / `convertModule`): the
 * engine reads every `registerGlobal([...])` call site in the program and
 * adds the listed tokens to every module's available set, so a dependency
 * injected anywhere resolves. Pass class references, symbol tokens, or the
 * same literals you would pass to `provide`.
 *
 * ```ts
 * import { registerGlobal } from 'nestwire';
 *
 * // The engine now resolves these in every module, everywhere.
 * registerGlobal([LegacyMetrics, 'FEATURE_FLAGS']);
 * ```
 *
 * For `@nestjs/config` specifically, prefer the type-level shadow
 * (`nestwire/types/nestjs-config`) — it needs no call site and keeps the
 * declaration in the types. `registerGlobal` is the escape hatch for
 * everything else.
 */
export function registerGlobal(tokens: readonly unknown[]): void {
	// Analysis-time declaration: the engine collects the call sites
	// statically. The runtime graph is untouched.
	void tokens;
}
