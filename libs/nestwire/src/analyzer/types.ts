/**
 * Flavor-agnostic output of the `@Module` analyzer.
 *
 * The analyzer reads real `@Module({...})` decorators from source and returns
 * this structured metadata. The TS 7 and TS 6 flavors produce the same shape;
 * the installed TypeScript version selects the flavor (see `detect.ts`).
 *
 * This is the bridge the README describes: decorators leave no type-level
 * trace, so the analyzer reads them out-of-band and the consumer (checker or
 * codegen) synthesizes the typed declarations from this metadata.
 */

/** How a provider/export/import token was written in the decorator. */
export type TokenKind =
	| 'class' // bare class reference: `Repo`
	| 'string' // string token: `'CONFIG'`
	| 'forwardRef' // forwardRef(() => Target)
	| 'descriptor' // { provide, useClass/useValue/useExisting/useFactory, inject }
	| 'unknown'; // anything else (kept as raw source text)

export interface TokenRef {
	kind: TokenKind;
	/** Class name, string-token value, or forwardRef target name when known. */
	name?: string;
	/** Descriptor only: the `provide` token name. */
	provide?: string;
	/** Descriptor only: `useClass` target name. */
	useClass?: string;
	/** Descriptor only: `useExisting` target name. */
	useExisting?: string;
	/** Descriptor only: `useFactory` function name. */
	useFactory?: string;
	/** Descriptor only: `inject` token names. */
	inject?: string[];
	/** Raw source text of the token (debugging / unknown shapes). */
	raw?: string;
}

/** One `@Module`-decorated class found in a source file. */
export interface ModuleMeta {
	/** Absolute path of the source file. */
	filePath: string;
	/** Decorated class name (e.g. `SampleModule`). */
	className: string;
	/** Decorator callee name as written (e.g. `Module`). */
	decoratorName: string;
	providers: TokenRef[];
	exports: TokenRef[];
	imports: TokenRef[];
	reexports: TokenRef[];
}

export interface AnalyzeOptions {
	/**
	 * Directory whose `node_modules` supplies the TypeScript instance to use.
	 * Defaults to `process.cwd()`. The analyzer resolves `typescript` (and its
	 * version-specific subpaths) from here, so it always uses the project's own
	 * compiler — this is what makes the ts6/ts7 flavor selection meaningful.
	 */
	projectDir?: string;
}

// ---------------------------------------------------------------------------
// Type-aware DI analysis (automatic interface ignoring)
// ---------------------------------------------------------------------------

/** Whether a constructor parameter can serve as an injection token. */
export type ParamVerdict = 'injectable' | 'ignored';

/** Why a parameter received its verdict. */
export type ParamReason =
	| 'class'
	| 'interface'
	| 'primitive'
	| 'any-or-unknown'
	| 'unresolved';

export interface ParamAnalysis {
	/** Parameter name. */
	name: string;
	/** Resolved type as text (e.g. `AppConfig`, `DbClient`, `string`). */
	typeText: string;
	/** `injectable` = must be provided; `ignored` = auto-skipped (interfaces and other non-token types). */
	verdict: ParamVerdict;
	reason: ParamReason;
}

export interface ProviderDiAnalysis {
	/** Provider token name (bare class, or a descriptor's `provide`). */
	provider: string;
	params: ParamAnalysis[];
}

export interface ModuleDiAnalysis {
	filePath: string;
	/** The `@Module`-decorated class name. */
	moduleClass: string;
	providers: ProviderDiAnalysis[];
}
