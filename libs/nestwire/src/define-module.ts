import type { ModuleMetadata, Type } from '@nestjs/common';

/**
 * Phantom brand carrying a module's flattened export surface.
 *
 * Required (not optional) on purpose: it is what lets the type system tell a
 * nestwire module apart from a plain token while flattening — only the result
 * of `defineModule` carries it. Never present at runtime; the plugin reads it
 * at the type level.
 */
declare const nestwireExports: unique symbol;

/**
 * A module declared through `defineModule`.
 *
 * `TExports` is the flattened list of symbols the module exports: its own
 * exports plus those of any re-exported modules, resolved inline so a consumer
 * reads the final surface directly — no recursion needed.
 */
export interface NestwireModule<TExports> {
	readonly [nestwireExports]: TExports;
}

/**
 * One `exports` entry, flattened: a re-exported module contributes its own
 * (already flattened) surface; a plain token (class, string, symbol) contributes
 * itself.
 */
type FlattenOne<H> = H extends NestwireModule<infer Sub> ? Sub : H;

/**
 * The flattened export surface of an `exports` list: the union of every entry,
 * with re-exported modules resolved inline. Recursion terminates because each
 * `defineModule` result already carries its own flattened surface.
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
 * Declares a nestwire module.
 *
 * Runtime is the identity function: the spec is returned untouched (cast). The
 * value is in the returned *type*, which carries the flattened export surface
 * as `TExports` — a flat union of every symbol the module exports, with
 * re-exported modules already resolved inline.
 *
 * The spec may carry a `module` field — any class works; its value is
 * irrelevant to nestwire and plays no part at runtime. That field is what makes
 * the result a `DynamicModule`: a module reference Nest accepts in another
 * module's `imports`/`exports`, i.e. a re-exportable module. Without it the
 * result is plain module metadata — fine for `@Module(defineModule({...}))`,
 * but not importable elsewhere.
 *
 * This performs no DI validation — that is the plugin's job (it reads the
 * decorators, resolves constructor parameters, skips interfaces, handles
 * `@Inject`/`@Optional`, ...). The strong type hands that validation a clean,
 * already-flattened symbol list, so its "what is available" lookup becomes a
 * type read instead of a graph walk.
 */
export function defineModule<
	const M extends ModuleMetadata & { module?: Type<unknown> },
>(spec: M): M & NestwireModule<FlattenedExports<M>> {
	return spec as unknown as M & NestwireModule<FlattenedExports<M>>;
}
