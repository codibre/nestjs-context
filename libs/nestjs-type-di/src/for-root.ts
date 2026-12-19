/* eslint-disable @typescript-eslint/no-explicit-any -- type-level DI: `any` is inherent to constructor token types. */

import type { EffectiveExports } from './exports';
import type { ModuleRef } from './module';
import type { AnyClass } from './tokens';

/** Phantom list of classes that must be exported by at least one module in `forRoot`. */
export interface ImportaArray<T extends readonly AnyClass[]> {
	readonly __requires: T;
}

/** Declares the classes a module group must collectively export. */
export function importaArray<const T extends readonly AnyClass[]>(
	...classes: T
): ImportaArray<T> {
	return classes as unknown as ImportaArray<T>;
}

type RequirementOf<R> =
	R extends ImportaArray<infer T extends readonly AnyClass[]>
		? InstanceType<T[number]>
		: never;

type ModulesEffectiveExports<M extends readonly unknown[]> =
	M extends readonly [infer H, ...infer T]
		?
				| (H extends ModuleRef ? EffectiveExports<H> : never)
				| ModulesEffectiveExports<T>
		: never;

type Unsatisfied<Req, Have> = Req extends any
	? [Extract<Have, Req>] extends [never]
		? Req
		: never
	: never;

type CoversCheck<R, M extends readonly unknown[]> =
	Unsatisfied<RequirementOf<R>, ModulesEffectiveExports<M>> extends never
		? unknown
		: {
				__ERRO_v0_requisitos_nao_exportados: Unsatisfied<
					RequirementOf<R>,
					ModulesEffectiveExports<M>
				>;
			};

/**
 * Wires a module group against the requirements declared with
 * {@link importaArray}: fails to compile when the effective exports (including
 * re-exports, recursively) of the given modules do not cover every requirement.
 */
export function forRoot<
	const M extends readonly ModuleRef[],
	R extends ImportaArray<readonly AnyClass[]>,
>(_modules: M, requires: R & CoversCheck<R, M>): R {
	return requires;
}
