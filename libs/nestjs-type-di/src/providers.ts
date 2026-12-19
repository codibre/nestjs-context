/* eslint-disable @typescript-eslint/no-explicit-any -- type-level DI: `any` is inherent to constructor token types. */

import type { AnyClass } from './tokens';

/**
 * A provider whose instance is built by a factory. `inject` is validated like
 * constructor parameters: every entry must be resolvable in the module, and
 * positionally matched against the `useFactory` parameters.
 */
export interface FactoryProvider<
	C extends AnyClass,
	F extends (...args: any[]) => any,
	I extends readonly AnyClass[],
> {
	readonly provide: C;
	readonly useFactory: F;
	readonly inject: I;
}

/**
 * Element allowed in `providers`. Supported forms (NestJS provider shapes,
 * type-only — tokens are classes):
 * - a bare token class (`providers: [Repo]`) — its constructor is validated;
 * - `{ provide, useClass }` — the `useClass` constructor is validated and its
 *   instance is made available under the token;
 * - `{ provide, useValue }` — accepted, NOT validated (a literal value has no
 *   dependencies to check); the token becomes available;
 * - `{ provide, useExisting }` — the target token must be resolvable in the
 *   module; the token is aliased to the target;
 * - `{ provide, useFactory, inject }` — `inject` is validated like constructor
 *   parameters and positionally matched against the factory parameters.
 */
export type ProviderEl =
	| AnyClass
	| {
			readonly provide: AnyClass;
			readonly useClass: AnyClass;
	  }
	| {
			readonly provide: AnyClass;
			readonly useValue: unknown;
	  }
	| {
			readonly provide: AnyClass;
			readonly useExisting: AnyClass;
	  }
	| {
			readonly provide: AnyClass;
			readonly useFactory: (...args: any[]) => any;
			readonly inject: readonly AnyClass[];
	  };

/**
 * Instance type produced by a provider element and added to the module's
 * available set: a bare class or a `useFactory`/`useValue` descriptor
 * contributes its `provide` token's instance; `useClass` contributes the
 * implementation's instance; `useExisting` contributes the token's instance
 * (so the target's own availability is still required, not self-satisfied).
 */
export type ProviderInstance<X> = X extends AnyClass
	? InstanceType<X>
	: X extends {
				readonly useClass: infer Impl;
		  }
		? Impl extends AnyClass
			? InstanceType<Impl>
			: never
		: X extends {
					readonly provide: infer C;
					readonly useExisting: AnyClass;
			  }
			? C extends AnyClass
				? InstanceType<C>
				: never
			: X extends {
						readonly provide: infer C;
						readonly useFactory: (...args: any[]) => any;
				  }
				? C extends AnyClass
					? InstanceType<C>
					: never
				: X extends {
							readonly provide: infer C;
							readonly useValue: unknown;
					  }
					? C extends AnyClass
						? InstanceType<C>
						: never
					: never;

/** Union of the instance types produced by every element of `P`. */
export type ProviderInstances<P extends readonly unknown[]> =
	P extends readonly [infer H, ...infer T]
		? ProviderInstance<H> | ProviderInstances<T>
		: never;

/**
 * Union of the tokens a providers array actually provides: a bare class is
 * its own token; a descriptor contributes its `provide` token. The checker
 * uses this to validate `exports` — only provided tokens may be exported.
 */
export type ProvidedTokens<P extends readonly unknown[]> = P extends readonly [
	infer H,
	...infer T,
]
	? H extends AnyClass
		? H | ProvidedTokens<T>
		: H extends { readonly provide: infer Token }
			? (Token extends AnyClass ? Token : never) | ProvidedTokens<T>
			: ProvidedTokens<T>
	: never;
