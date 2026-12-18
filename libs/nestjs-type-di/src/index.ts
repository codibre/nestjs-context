/* eslint-disable @typescript-eslint/no-explicit-any --
 * Type-level DI library: `any` is inherent to constructor token types.
 * The canonical token type is `abstract new (...args: any[]) => any`;
 * `unknown` in parameter position breaks assignability of concrete classes
 * to the token constraint (parameter contravariance). */

/**
 * nestjs-type-di — v0
 *
 * Compile-time DI completeness validation for a declared NestJS-style module
 * discipline. Type-only: there is no runtime validation here — NestJS already
 * validates at bootstrap. Everything in this package happens in the type system.
 *
 * v0 supports one explicitly declared style; it does not work in general.
 * See README.md ("Supported style — the v0 discipline").
 */

/* ========== tokens ========== */

/** Anything usable as an injection token: a class or an abstract class. */
export type AnyClass = abstract new (...args: any[]) => any;

/* ========== module descriptor (phantom, type-level) ========== */

/** Reference to any module produced by {@link defineModule}. */
export type ModuleRef = ModuleDecl<any, any, any>;

/**
 * Phantom descriptor of a module. The type parameters record, for later
 * inspection: the declared providers (classes and useFactory descriptors),
 * the exported classes and the re-exported modules.
 */
export interface ModuleDecl<
	P extends readonly unknown[] = readonly [],
	E extends readonly AnyClass[] = readonly [],
	R extends readonly ModuleRef[] = readonly [],
> {
	readonly __providers?: P;
	readonly __exports?: E;
	readonly __reexports?: R;
}

/* ========== useFactory descriptor ========== */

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

/* ========== v0 discipline: ignorable parameter types ========== */

/**
 * Augment this interface (declaration merging) to declare types that cannot
 * serve as injection symbols and must be ignored by the completeness check:
 *
 * ```ts
 * declare module 'nestjs-type-di' {
 *   interface TypeDiIgnored {
 *     appConfig: AppConfig
 *     stringCache: Map<string, string>
 *   }
 * }
 * ```
 *
 * TypeScript cannot distinguish an interface from a class instance type
 * (structural typing), so interfaces reached through constructor parameters
 * must be declared here; otherwise they are reported as missing dependencies.
 * Built-in generics (`Map`, `Set`, `Promise`, ...) used as constructor
 * parameter types also need to be declared here.
 */
export interface TypeDiIgnored {}

type IgnoredTypes = TypeDiIgnored[keyof TypeDiIgnored];

/** Parameter types that are structurally provably not tokens. */
type IsAutoIgnored<H> = 0 extends 1 & H
	? true // any
	: unknown extends H
		? true // unknown
		: [H] extends [
					string | number | boolean | symbol | bigint | null | undefined | void,
			  ]
			? true // primitives (never lands here too)
			: [H] extends [readonly any[]]
				? true // arrays and tuples
				: [H] extends [(...args: never[]) => unknown]
					? true // functions
					: false;

/**
 * Whether a constructor parameter type `H` must be ignored by the checker.
 * True for auto-ignorable types and for types declared in {@link TypeDiIgnored}.
 */
export type IsIgnored<H> =
	IsAutoIgnored<H> extends true
		? true
		: [H] extends [IgnoredTypes]
			? true
			: false;

/* ========== what a module can resolve ========== */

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

type ProviderInstances<P extends readonly unknown[]> = P extends readonly [
	infer H,
	...infer T,
]
	? ProviderInstance<H> | ProviderInstances<T>
	: never;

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

type ImportedEffectiveExports<I extends readonly unknown[]> =
	I extends readonly [infer H, ...infer T]
		?
				| (H extends ModuleRef ? EffectiveExports<H> : never)
				| ImportedEffectiveExports<T>
		: never;

/** Types resolvable while declaring a module: own providers + effective exports of imports. */
type AvailableFor<P extends readonly unknown[], I extends readonly unknown[]> =
	| ProviderInstances<P>
	| ImportedEffectiveExports<I>;

/* ========== completeness check ========== */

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
 * `__ERRO_v0_dependencias_ausentes`.
 */
type AssertModule<P extends readonly unknown[], I extends readonly unknown[]> =
	MissingUnion<P, AvailableFor<P, I>> extends never
		? unknown
		: { __ERRO_v0_dependencias_ausentes: MissingUnion<P, AvailableFor<P, I>> };

/* ========== defineModule ========== */

/**
 * Declares a module and validates, at compile time, that every constructor
 * parameter of every provider is resolvable: provided in the same module, or
 * exported (directly or through re-exports, recursively) by an imported module.
 *
 * Runtime is identity: the value is the spec itself. All the power is in the types.
 */
export function defineModule<
	const P extends readonly ProviderEl[],
	const E extends readonly AnyClass[] = readonly [],
	const R extends readonly ModuleRef[] = readonly [],
	const I extends readonly ModuleRef[] = readonly [],
>(
	spec: {
		providers: P;
		exports?: E;
		reexports?: R;
		imports?: I;
	} & AssertModule<P, I>,
): ModuleDecl<P, E, R> {
	return spec as unknown as ModuleDecl<P, E, R>;
}

/* ========== importaArray + forRoot ========== */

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
>(modules: M, requires: R & CoversCheck<R, M>): R {
	void modules;
	return requires;
}
