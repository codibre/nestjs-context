/* eslint-disable @typescript-eslint/no-explicit-any -- type-level DI: `any` is inherent to constructor token types. */

import type { ImportedEffectiveExports } from './exports';
import type { IsIgnored } from './ignored';
import type { ProviderInstances } from './providers';
import type { AnyClass } from './tokens';

/** Types resolvable while declaring a module: own providers + effective exports of imports. */
type AvailableFor<P extends readonly unknown[], I extends readonly unknown[]> =
	| ProviderInstances<P>
	| ImportedEffectiveExports<I>;

/** Constructor parameter types of `C` that nothing in `Avail` can satisfy. */
export type MissingFor<C extends AnyClass, Avail> = MissingList<
	ConstructorParameters<C>,
	Avail
>;

type MissingList<
	Args extends readonly unknown[],
	Avail,
> = Args extends readonly [infer H, ...infer T]
	?
			| (IsIgnored<H> extends true
					? never
					: [Extract<Avail, H>] extends [never]
						? H
						: never)
			| MissingList<T, Avail>
	: never;

type InjectMissing<I extends readonly unknown[], Avail> = I extends readonly [
	infer H,
	...infer T,
]
	?
			| (H extends AnyClass
					? [Extract<Avail, InstanceType<H>>] extends [never]
						? InstanceType<H>
						: never
					: never)
			| InjectMissing<T, Avail>
	: never;

/**
 * Positional match between `useFactory` parameters and `inject` entries:
 * `inject[i]`'s instance must satisfy `Parameters<F>[i]`. Parameters whose
 * type is ignored consume their position without being checked.
 */
type ParamDivergence<
	Ps extends readonly unknown[],
	I extends readonly unknown[],
> = Ps extends readonly [infer P, ...infer PT]
	? I extends readonly [infer H, ...infer T]
		?
				| (IsIgnored<P> extends true
						? never
						: H extends AnyClass
							? [Extract<InstanceType<H>, P>] extends [never]
								? P
								: never
							: never)
				| ParamDivergence<PT, T>
		: (IsIgnored<P> extends true ? never : P) | ParamDivergence<PT, readonly []>
	: [I] extends [readonly []]
		? never
		: FactoryInjectLongerThanParams;

/** Reported when a useFactory declares more `inject` entries than parameters. */
export interface FactoryInjectLongerThanParams {
	readonly __v0_error: 'useFactory declares more inject entries than useFactory parameters';
}

type FactoryMissing<
	F extends (...args: any[]) => any,
	I extends readonly unknown[],
	Avail,
> = InjectMissing<I, Avail> | ParamDivergence<Parameters<F>, I>;

type ProviderMissing<X, Avail> = X extends AnyClass
	? MissingFor<X, Avail>
	: X extends { readonly useClass: infer Impl }
		? Impl extends AnyClass
			? MissingFor<Impl, Avail>
			: never
		: X extends { readonly useExisting: infer T }
			? T extends AnyClass
				? [Extract<Avail, InstanceType<T>>] extends [never]
					? InstanceType<T>
					: never
				: never
			: X extends { readonly useFactory: infer F; readonly inject: infer I }
				? F extends (...args: any[]) => any
					? I extends readonly AnyClass[]
						? FactoryMissing<F, I, Avail>
						: never
					: never
				: X extends { readonly useValue: unknown }
					? never
					: never;

type MissingUnion<P extends readonly unknown[], Avail> = P extends readonly [
	infer H,
	...infer T,
]
	? ProviderMissing<H, Avail> | MissingUnion<T, Avail>
	: never;

/**
 * Intersects the module spec with an impossible type when dependencies are
 * missing, surfacing them at the call site as
 * `__ERRO_v0_dependencias_ausentes`. Internal: used by `defineModule`.
 */
export type AssertModule<
	P extends readonly unknown[],
	I extends readonly unknown[],
> =
	MissingUnion<P, AvailableFor<P, I>> extends never
		? unknown
		: { __ERRO_v0_dependencias_ausentes: MissingUnion<P, AvailableFor<P, I>> };
