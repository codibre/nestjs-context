import type { ModuleMetadata, Type } from '@nestjs/common';

/**
 * Phantom brand carrying a module's flattened export surface.
 *
 * A named property — not a unique symbol — on purpose: the plugin reads it at
 * the type level via `checker.getTypeAtLocation(...).getProperty(...)`. A
 * unique symbol's property name is mangled internally (`__@sym@N`) and not
 * stable across compilations, which would make that read fragile; a stable name
 * does not. Never present at runtime — `dynModule` / `convertModule` cast the
 * value — so it is type-only, exactly like the symbol it replaces.
 */
export interface DynModule<TExports> {
	readonly __nestwireExports__: TExports;
}

/**
 * One `exports` entry, flattened: a re-exported dynModule contributes its own
 * (already flattened) surface; a plain token (class, string, symbol) contributes
 * itself.
 */
type FlattenOne<H> = H extends DynModule<infer Sub> ? Sub : H;

/**
 * The flattened export surface of an `exports` list: the union of every entry,
 * with re-exported modules resolved inline. Recursion terminates because each
 * `dynModule` result already carries its own flattened surface.
 *
 * Cyclic re-exports (A re-exports B, B re-exports A) are not deduplicated yet —
 * they would hit TypeScript's recursion limit. Edge case, tracked.
 */
type FlattenList<E> = E extends readonly [infer H, ...infer T]
	? FlattenOne<H> | FlattenList<T>
	: E extends readonly unknown[]
		? E[number]
		: never;

/** The flattened export surface of a module spec. */
type FlattenedExports<M> = M extends { exports: infer E }
	? FlattenList<E>
	: never;

/**
 * Declares a dynamic module — the `forRoot` / `DynamicModule` world.
 *
 * Runtime is the identity function: the spec is returned untouched (cast). The
 * value is in the returned *type*, which carries the flattened export surface
 * as `TExports` — a flat union of every symbol the module exports, with
 * re-exported modules already resolved inline. The plugin reads that surface
 * straight off the type, so it never walks the import graph for a dynModule.
 *
 * Use it where a `DynamicModule` is expected — above all as the return value of
 * a `forRoot` (or `forRootAsync`) static. Do NOT annotate that function's
 * return type: an explicit `: DynamicModule` would erase the brand and hide the
 * exports from the plugin. The `module` field is what makes the result a module
 * reference Nest accepts in another module's `imports`.
 *
 * This performs no DI validation — that is the plugin's job (it reads the
 * decorators, resolves constructor parameters, skips interfaces, handles
 * `@Inject`/`@Optional`, ...). The strong type hands that validation a clean,
 * already-flattened symbol list.
 */
export function dynModule<
	const M extends ModuleMetadata & { module?: Type<unknown> },
>(spec: M): M & DynModule<FlattenedExports<M>> {
	return spec as unknown as M & DynModule<FlattenedExports<M>>;
}
