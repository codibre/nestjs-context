/* eslint-disable @typescript-eslint/no-explicit-any -- type-level DI: `any` is inherent to constructor token types. */

import type { ModuleDecl, ModuleRef } from './module';
import type { AnyClass } from './tokens';

type ExportsOf<M> = M extends ModuleDecl<any, infer E, any> ? E : readonly [];

type ReexportsOf<M> = M extends ModuleDecl<any, any, infer R> ? R : readonly [];

type ExportsInstances<E extends readonly unknown[]> = E extends readonly [
	infer H,
	...infer T,
]
	? (H extends AnyClass ? InstanceType<H> : never) | ExportsInstances<T>
	: never;

/**
 * Everything a module effectively exports: its own exports plus the exports of
 * re-exported modules, recursively (deduplicated per path so diamond-shaped
 * re-exports stay finite).
 */
export type EffectiveExports<M> =
	| ExportsInstances<ExportsOf<M>>
	| ReexportedExports<ReexportsOf<M>, never>;

type ReexportedExports<
	R extends readonly unknown[],
	Seen,
> = R extends readonly [infer H, ...infer T]
	? ExpandReexport<H, Seen> | ReexportedExports<T, Seen | H>
	: never;

type ExpandReexport<M, Seen> = [Extract<Seen, M>] extends [never]
	? ExportsInstances<ExportsOf<M>> | ReexportedExports<ReexportsOf<M>, Seen | M>
	: never;

/** Effective exports of every module in `I`, unioned. Internal: used by the checker. */
export type ImportedEffectiveExports<I extends readonly unknown[]> =
	I extends readonly [infer H, ...infer T]
		?
				| (H extends ModuleRef ? EffectiveExports<H> : never)
				| ImportedEffectiveExports<T>
		: never;
