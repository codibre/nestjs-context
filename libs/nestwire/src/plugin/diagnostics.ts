/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, no-bitwise --
 * This file is a TypeScript Language Service plugin core. The `ts` namespace is
 * the instance injected by tsserver (dynamic, untyped boundary — same pattern as
 * src/analyzer/ts6.ts), so every API/node access crosses this intentional dynamic
 * boundary. `no-bitwise` is off because SymbolFlags checks are inherent bitwise
 * operations. Runtime shape is validated by tests.
 */

/** Diagnostic code + source the editor shows for nestwire DI errors. */
export const DI_CODE = 6130;
export const DI_SOURCE = 'nestwire';

/** Safety cap while following import/re-export alias chains. */
const MAX_ALIAS_HOPS = 16;
/** Safety cap while resolving token constants (const A = B = 'x'). */
const MAX_TOKEN_HOPS = 16;

// ---------------------------------------------------------------------------
// Decorator reading (operates on program AST nodes with the injected `ts`)
// ---------------------------------------------------------------------------

/** Decorators of a node (class, method, property or parameter). TS >= 5 keeps
 *  them in `modifiers`; `ts.getDecorators` (TS >= 4.8) is the canonical source. */
function decoratorsOf(node: any, ts: any): any[] {
	if (typeof ts.getDecorators === 'function') {
		const found = ts.getDecorators(node);
		if (found) return [...found];
	}
	const mods = node.modifiers;
	if (!mods) return [];
	return mods.filter((m: any) => m.kind === ts.SyntaxKind.Decorator);
}

function decoratorCalleeName(dec: any, ts: any): string {
	const expr = dec.expression;
	if (!expr) return '';
	return ts.isCallExpression(expr) ? expr.expression.getText() : expr.getText();
}

/** Reads a `@Module({...})` argument into raw AST nodes keyed by property name. */
function readModuleArgNodes(dec: any, ts: any): Record<string, any[]> | null {
	const expr = dec.expression;
	if (!expr || !ts.isCallExpression(expr)) return null;
	const arg0 = expr.arguments[0];
	if (!arg0 || !ts.isObjectLiteralExpression(arg0)) return null;
	const out: Record<string, any[]> = {};
	for (const prop of arg0.properties) {
		if (!ts.isPropertyAssignment(prop)) continue;
		const init = prop.initializer;
		if (init && ts.isArrayLiteralExpression(init)) {
			out[prop.name.getText()] = [...init.elements];
		}
	}
	return out;
}

/** Finds every `@Module`-decorated class in a SourceFile, with its arg nodes. */
function findModuleClasses(
	ts: any,
	sf: any,
): Array<{ node: any; argNodes: Record<string, any[]> }> {
	const result: Array<{ node: any; argNodes: Record<string, any[]> }> = [];
	const visit = (node: any): void => {
		if (ts.isClassDeclaration(node) && node.name) {
			for (const dec of decoratorsOf(node, ts)) {
				if (decoratorCalleeName(dec, ts) !== 'Module') continue;
				const argNodes = readModuleArgNodes(dec, ts);
				if (argNodes) result.push({ node, argNodes });
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return result;
}

/** Reads `@Inject(...)` / `@Optional()` from a parameter or property node. */
function readInjectDecorators(
	node: any,
	ts: any,
): { hasInject: boolean; injectToken: any; hasOptional: boolean } {
	let hasInject = false;
	let injectToken: any;
	let hasOptional = false;
	for (const dec of decoratorsOf(node, ts)) {
		const name = decoratorCalleeName(dec, ts);
		if (name === 'Inject') {
			hasInject = true;
			const expr = dec.expression;
			if (expr && ts.isCallExpression(expr) && expr.arguments.length > 0) {
				injectToken = expr.arguments[0];
			}
		} else if (name === 'Optional') {
			hasOptional = true;
		}
	}
	return { hasInject, injectToken, hasOptional };
}

// ---------------------------------------------------------------------------
// Symbol resolution (via the checker — resolves cross-file transparently)
// ---------------------------------------------------------------------------

/**
 * Resolves a reference node to the canonical (non-alias) symbol it names.
 *
 * `getSymbolAtLocation` returns an *alias* symbol for imported references,
 * while a constructor parameter's `type.getSymbol()` returns the original
 * declaration's symbol — two distinct objects for the same class. Following the
 * alias chain with `getImmediateAliasedSymbol` lines the two sides up so
 * `available` membership checks match. `getImmediateAliasedSymbol` is a
 * long-standing checker method (not in the public .d.ts), hence the guard.
 */
function canonicalSymbol(ts: any, checker: any, node: any): any {
	let sym = checker.getSymbolAtLocation(node);
	if (!sym) return undefined;
	let hops = 0;
	while ((sym.flags & ts.SymbolFlags.Alias) !== 0 && hops < MAX_ALIAS_HOPS) {
		const next =
			typeof checker.getImmediateAliasedSymbol === 'function'
				? checker.getImmediateAliasedSymbol(sym)
				: undefined;
		if (!next || next === sym) break;
		sym = next;
		hops++;
	}
	return sym;
}

/** Resolves a reference node to the ClassDeclaration it names (cross-file). */
function resolveClassNode(ts: any, checker: any, node: any): any | null {
	if (!node) return null;
	const sym = canonicalSymbol(ts, checker, node);
	if (!sym) return null;
	for (const decl of sym.declarations || []) {
		if (ts.isClassDeclaration(decl)) return decl;
	}
	return null;
}

/** Finds the `@Module` arg nodes of a (possibly cross-file) class declaration. */
function moduleArgNodesOfClass(
	ts: any,
	classNode: any,
): Record<string, any[]> | null {
	for (const dec of decoratorsOf(classNode, ts)) {
		if (decoratorCalleeName(dec, ts) !== 'Module') continue;
		return readModuleArgNodes(dec, ts);
	}
	return null;
}

/** Returns the initializer of a provider descriptor property (e.g. `useClass`). */
function descriptorInit(el: any, key: string, ts: any): any {
	for (const prop of el.properties) {
		if (ts.isPropertyAssignment(prop) && prop.name.getText() === key) {
			return prop.initializer;
		}
	}
	return undefined;
}

/**
 * Resolves a `providers` entry to the object literal that describes it.
 *
 * Providers are often hoisted into a `const` (required when a descriptor uses a
 * field absent from Nest's provider types, e.g. `multi`), so an entry may be an
 * identifier naming such a constant. Bare classes resolve to `null` — they have
 * no descriptor.
 */
function providerDescriptor(el: any, ts: any, checker: any): any | null {
	if (ts.isObjectLiteralExpression(el)) return el;
	if (!ts.isIdentifier(el)) return null;
	const sym = canonicalSymbol(ts, checker, el);
	for (const decl of sym?.declarations || []) {
		if (
			ts.isVariableDeclaration(decl) &&
			decl.initializer &&
			ts.isObjectLiteralExpression(decl.initializer)
		) {
			return decl.initializer;
		}
	}
	return null;
}

// ---------------------------------------------------------------------------
// Token engine — resolve a DI token expression to a canonical match key
// ---------------------------------------------------------------------------

/**
 * Resolves a DI token expression (the argument of `@Inject(...)`, a `provide:`
 * value, an `exports`/`inject`/`useExisting` entry) to a canonical key that can
 * be matched against the module's available tokens:
 *
 * - string / number literal — or a `const` that resolves to one — → the primitive
 *   value, so `@Inject(TOKEN)` matches `provide: 'CONNECTION'` when
 *   `const TOKEN = 'CONNECTION'`;
 * - class / symbol / enum-member reference → its canonical symbol (identity);
 * - `forwardRef(() => X)` → the key of `X`.
 *
 * Returns `undefined` when the token cannot be determined statically (callers
 * then skip rather than emit a false positive).
 */
function resolveTokenKey(ts: any, checker: any, node: any, depth = 0): any {
	if (!node || depth > MAX_TOKEN_HOPS) return undefined;

	// forwardRef(() => X) → resolve X
	if (
		ts.isCallExpression(node) &&
		decoratorCalleeName(node, ts) === 'forwardRef'
	) {
		const arg = node.arguments[0];
		if (arg && (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg))) {
			if (arg.body) return resolveTokenKey(ts, checker, arg.body, depth + 1);
		}
		return undefined;
	}

	// literal tokens
	if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
		return node.text;
	}
	if (ts.isNumericLiteral(node)) return Number(node.text);

	// reference → canonical symbol
	const sym = canonicalSymbol(ts, checker, node);
	if (!sym) return undefined;

	// a `const TOKEN = <literal | alias>` resolves to its value, so the same
	// token matches whether written as the const or the literal
	for (const decl of sym.declarations || []) {
		if (!ts.isVariableDeclaration(decl) || !decl.initializer) continue;
		const init = decl.initializer;
		if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) {
			return init.text;
		}
		if (ts.isNumericLiteral(init)) return Number(init.text);
		if (ts.isIdentifier(init) || ts.isPropertyAccessExpression(init)) {
			return resolveTokenKey(ts, checker, init, depth + 1);
		}
	}

	// default: the symbol itself (class / symbol / enum member) — identity match
	return sym;
}

/** Human-readable name for a token expression, for diagnostic messages. */
function tokenDisplayName(node: any, ts: any): string {
	if (!node) return '?';
	if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
		return node.text;
	}
	if (ts.isIdentifier(node)) return node.text;
	try {
		return node.getText();
	} catch {
		return '?';
	}
}

// ---------------------------------------------------------------------------
// Available-token set (what a module's providers may consume)
// ---------------------------------------------------------------------------

/**
 * Adds the tokens a module makes available to its OWN providers. A provider
 * registers under its `provide` token (a bare class registers under itself);
 * the `useClass` implementation is NOT a token unless separately provided —
 * this mirrors Nest, where `{ provide: X, useClass: Y }` resolves `X`, not `Y`.
 */
function addOwnProviderTokens(
	ts: any,
	checker: any,
	argNodes: Record<string, any[]>,
	available: Set<any>,
): void {
	for (const el of argNodes.providers || []) {
		// A descriptor written inline or hoisted into a `const` contributes its
		// `provide` token; a bare class contributes its own token.
		const descriptor = providerDescriptor(el, ts, checker);
		const tokenNode = descriptor
			? descriptorInit(descriptor, 'provide', ts)
			: el;
		if (tokenNode) {
			const key = resolveTokenKey(ts, checker, tokenNode);
			if (key !== undefined) available.add(key);
		}
	}
}

/** The expression of the first `return` statement in a function body. */
function findReturnedExpression(ts: any, body: any): any {
	let found: any;
	const visit = (node: any): void => {
		if (found) return;
		if (ts.isReturnStatement(node) && node.expression) {
			found = node.expression;
			return;
		}
		ts.forEachChild(node, visit);
	};
	visit(body);
	return found;
}

/**
 * Resolves the `dynModule` spec — the object literal passed to `dynModule(...)`
 * — that an import expression refers to, whether written inline, hoisted into
 * a `const`, or returned from a `forRoot`-style static. Returns undefined when
 * the expression is not backed by a `dynModule` call (a `convertModule`, an
 * `@Module` class, ...), so the caller can fall back to the brand or the
 * decorator path.
 */
function findDynModuleSpec(
	ts: any,
	checker: any,
	el: any,
	depth = 0,
): any | undefined {
	if (!el || depth > MAX_TOKEN_HOPS) return undefined;

	if (ts.isCallExpression(el)) {
		if (decoratorCalleeName(el, ts) === 'dynModule') {
			const spec = el.arguments[0];
			return spec && ts.isObjectLiteralExpression(spec) ? spec : undefined;
		}
		// Foo.forRoot() / Foo.forRootAsync() — a static factory whose body
		// returns a dynModule. Resolve the host class, find the method, then
		// follow its return expression.
		const callee = el.expression;
		if (ts.isPropertyAccessExpression(callee)) {
			const host = resolveClassNode(ts, checker, callee.expression);
			if (!host) return undefined;
			const methodName = callee.name.getText();
			for (const member of host.members || []) {
				if (member.name?.getText?.() !== methodName || !member.body) continue;
				const returned = findReturnedExpression(ts, member.body);
				if (returned) {
					const found = findDynModuleSpec(ts, checker, returned, depth + 1);
					if (found) return found;
				}
			}
		}
		return undefined;
	}

	if (ts.isIdentifier(el)) {
		const sym = canonicalSymbol(ts, checker, el);
		for (const decl of sym?.declarations || []) {
			if (ts.isVariableDeclaration(decl) && decl.initializer) {
				return findDynModuleSpec(ts, checker, decl.initializer, depth + 1);
			}
		}
	}
	return undefined;
}

/** The `exports` array elements of a dynModule spec (empty when absent). */
function dynModuleExportNodes(spec: any, ts: any): any[] {
	const node = descriptorInit(spec, 'exports', ts);
	return node && ts.isArrayLiteralExpression(node) ? [...node.elements] : [];
}

/**
 * Shared export resolution — the one place `exports` entries become tokens.
 *
 * Both module flavors funnel through here, so a token resolves identically no
 * matter where it is exported from:
 * - a re-exported `@Module` class contributes its own exports (recursively);
 * - a re-exported `dynModule` contributes its exports (recursively);
 * - anything else is a provider token, resolved by the same `resolveTokenKey`
 *   the `@Module` path uses — so a string/symbol token exported by a dynModule
 *   matches `@Inject(TOKEN)` exactly like one exported by an `@Module`.
 *
 * `seen` dedups diamond-shaped / cyclic re-export graphs so recursion stays
 * finite.
 */
function addExportsToAvailable(
	ts: any,
	checker: any,
	exportNodes: any[] | undefined,
	available: Set<any>,
	seen: Set<any>,
): void {
	for (const el of exportNodes || []) {
		// A re-exported module? An `exports` entry that is itself an @Module class.
		const exported = resolveClassNode(ts, checker, el);
		if (exported && moduleArgNodesOfClass(ts, exported)) {
			// eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: re-export chains cycle between these two
			addEffectiveExportTokens(ts, checker, exported, available, seen);
			continue;
		}
		// A re-exported dynModule? Contribute its exports.
		const spec = findDynModuleSpec(ts, checker, el);
		if (spec) {
			if (!seen.has(spec)) {
				seen.add(spec);
				addExportsToAvailable(
					ts,
					checker,
					dynModuleExportNodes(spec, ts),
					available,
					seen,
				);
			}
			continue;
		}
		// Otherwise it is a provider token (class, string, symbol, ...).
		const key = resolveTokenKey(ts, checker, el);
		if (key !== undefined) available.add(key);
	}
}

/**
 * Adds everything an `@Module` class `classNode` effectively exports to
 * `available`, through the shared export resolution.
 *
 * Nest's re-export mechanism: a module lists ANOTHER module in its own
 * `exports` (`@Module({ imports: [B], exports: [B] })`), re-exporting B's
 * providers, so chains (A exports C, C exports B) resolve.
 */
function addEffectiveExportTokens(
	ts: any,
	checker: any,
	classNode: any,
	available: Set<any>,
	seen: Set<any>,
): void {
	if (seen.has(classNode)) return;
	seen.add(classNode);
	const argNodes = moduleArgNodesOfClass(ts, classNode);
	if (!argNodes) return;
	addExportsToAvailable(ts, checker, argNodes.exports, available, seen);
}

/**
 * Adds the export surface of a `DynModule`-branded value to `available` by
 * reading the brand off its type. This is the fallback for modules whose spec
 * the AST pass cannot reach: `convertModule` (its exports live in the type
 * argument, not an object literal) and any dynModule too dynamic to trace.
 * Type-only: it resolves class exports (by symbol) and token exports (literal
 * types by value); a safety net, not the primary path.
 * Returns false when the expression carries no brand (a plain `@Module` class
 * import), so the caller falls back to the decorator-based resolution.
 */
// Mirrors the `DynModule` brand property in ../dyn-module.ts; the forRoot
// parity fixtures fail loudly if the two ever drift apart.
const DYN_MODULE_EXPORTS = '__nestwireExports__';

/**
 * Adds the tokens a brand payload contributes — the same key shapes the
 * @Module/dynModule paths produce, so `@Inject(TOKEN)` matches a token
 * exported by a convertModule exactly like one exported by an `@Module` or a
 * dynModule. Union payloads recurse (a dynModule can export several tokens).
 */
function addTypeTokens(ts: any, checker: any, t: any, target: Set<any>): void {
	if (t.isUnion()) {
		for (const c of t.types) addTypeTokens(ts, checker, c, target);
		return;
	}
	// A token export — a string/number literal type — carries its value
	// directly. Resolve it to that value, the same key `resolveTokenKey`
	// yields for the @Module/dynModule paths.
	if (typeof t.value === 'string' || typeof t.value === 'number') {
		target.add(t.value);
		return;
	}
	const sym = t.getSymbol();
	if (sym) target.add(sym);
}

/**
 * The `DynModule` brand payload of a type, or undefined. The direct property
 * read covers plain branded types and the intersection shape
 * (`Promise<DynamicModule> & DynModule<T>` — an async `forRoot` shadow); a
 * UNION (`DynamicModule | DynModule<T>` — a sync `forRoot` shadow) hides the
 * brand on one constituent, and `getProperty` only resolves properties
 * present on ALL members, so union constituents are iterated.
 */
function brandTypeOf(ts: any, checker: any, type: any, el: any): any {
	if (!type || typeof type.getProperty !== 'function') return undefined;
	const brand = type.getProperty(DYN_MODULE_EXPORTS);
	if (brand) return checker.getTypeOfSymbolAtLocation(brand, el);
	if (typeof type.isUnion === 'function' && type.isUnion()) {
		for (const c of type.types) {
			const b =
				typeof c.getProperty === 'function'
					? c.getProperty(DYN_MODULE_EXPORTS)
					: undefined;
			if (b) return checker.getTypeOfSymbolAtLocation(b, el);
		}
	}
	return undefined;
}

function addBrandExportTokens(
	ts: any,
	checker: any,
	el: any,
	available: Set<any>,
): boolean {
	let type: any;
	try {
		type = checker.getTypeAtLocation(el);
	} catch {
		return false;
	}
	const exportsType = brandTypeOf(ts, checker, type, el);
	if (!exportsType) return false;
	addTypeTokens(ts, checker, exportsType, available);
	return true;
}

// ---------------------------------------------------------------------------
// Program-wide globals (issue #29)
// ---------------------------------------------------------------------------

/**
 * Tokens every module may consume, collected once per program:
 * - `registerGlobal([...])` call sites — the explicit escape hatch;
 * - `X.forRoot({ isGlobal: true })` / `X.forRootAsync({ isGlobal: true })` —
 *   the call's brand payload is promoted, mirroring Nest's global modules
 *   (the `@nestjs/config` shadow stamps that brand onto `forRoot`);
 * - source `@Global()` classes — their effective export surface is promoted
 *   (the decorator is Nest's only supported global-module form: ModuleMetadata
 *   has no `global` property).
 *
 * Nest semantics: a global module's exports resolve in every module, so the
 * engine unions this set into each module's available tokens. Compiled global
 * modules stay invisible (the AST cannot read them) — `registerGlobal` covers
 * those.
 */
const globalTokensCache = new WeakMap<object, Set<any>>();

/** The simple name of a call's callee (`f` or `ns.f`). */
function callCalleeName(node: any, ts: any): string {
	const expr = node.expression;
	if (ts.isIdentifier(expr)) return expr.text;
	if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
	return '';
}

/** Does an object literal carry `<name>: true`? (literal `true` only) */
function hasTrueProperty(obj: any, name: string, ts: any): boolean {
	for (const prop of obj.properties) {
		if (!ts.isPropertyAssignment(prop)) continue;
		if (prop.name.getText() !== name) continue;
		const init = prop.initializer;
		if (
			init &&
			(init.kind === ts.SyntaxKind.TrueKeyword || init.getText() === 'true')
		) {
			return true;
		}
	}
	return false;
}

function collectGlobalTokens(ts: any, checker: any, program: any): Set<any> {
	const cached = globalTokensCache.get(program);
	if (cached) return cached;
	const ambient = new Set<any>();
	for (const sf of program.getSourceFiles()) {
		// Consumer source only: declaration files and node_modules carry no
		// call sites worth scanning (and would slow the pass down).
		if (sf.fileName.endsWith('.d.ts') || sf.fileName.includes('node_modules')) {
			continue;
		}
		const visit = (node: any): void => {
			if (ts.isCallExpression(node)) {
				const callee = callCalleeName(node, ts);
				if (callee === 'registerGlobal') {
					const arg = node.arguments[0];
					if (arg && ts.isArrayLiteralExpression(arg)) {
						for (const el of arg.elements) {
							const key = resolveTokenKey(ts, checker, el);
							if (key !== undefined) ambient.add(key);
						}
					}
				} else if (callee === 'forRoot' || callee === 'forRootAsync') {
					const arg = node.arguments[0];
					if (
						arg &&
						ts.isObjectLiteralExpression(arg) &&
						hasTrueProperty(arg, 'isGlobal', ts)
					) {
						let type: any;
						try {
							type = checker.getTypeAtLocation(node);
						} catch {
							type = undefined;
						}
						const exportsType = brandTypeOf(ts, checker, type, node);
						if (exportsType) addTypeTokens(ts, checker, exportsType, ambient);
					}
				}
			}
			if (ts.isClassDeclaration(node) && node.name) {
				// Nest's supported global-module form is the `@Global()`
				// decorator (ModuleMetadata has NO `global` property — TS
				// rejects it — so there is nothing to detect there).
				let isGlobal = false;
				for (const dec of decoratorsOf(node, ts)) {
					if (decoratorCalleeName(dec, ts) === 'Global') {
						isGlobal = true;
						break;
					}
				}
				if (isGlobal) {
					addEffectiveExportTokens(ts, checker, node, ambient, new Set());
				}
			}
			ts.forEachChild(node, visit);
		};
		visit(sf);
	}
	globalTokensCache.set(program, ambient);
	return ambient;
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

function pushDiagnostic(
	ts: any,
	sf: any,
	anchor: any,
	messageText: string,
	diagnostics: any[],
): void {
	let start = 0;
	let length = 0;
	try {
		start = anchor.getStart(sf);
		length = anchor.getEnd() - start;
	} catch {
		start = anchor.pos;
		length = Math.max(0, anchor.end - anchor.pos);
	}
	diagnostics.push({
		category: ts.DiagnosticCategory.Error,
		code: DI_CODE,
		file: sf,
		start,
		length,
		messageText,
		source: DI_SOURCE,
	});
}

/** A required token is not provided by this module or its imports. */
function pushMissing(
	ts: any,
	sf: any,
	anchor: any,
	tokenName: string,
	providerName: string,
	diagnostics: any[],
): void {
	pushDiagnostic(
		ts,
		sf,
		anchor,
		`nestwire: dependency '${tokenName}' required by '${providerName}' ` +
			'is not provided. Add it to this module providers, or import a module that exports it.',
		diagnostics,
	);
}

/**
 * A parameter has no `@Inject` and a type NestJS erases at runtime (interface,
 * object literal type, primitive, `any`). Nest emits no token for it, so
 * bootstrap fails — we report it at compile time instead (the local-error
 * benefit over Nest's global bootstrap failure).
 */
function pushUnresolvable(
	ts: any,
	sf: any,
	anchor: any,
	typeText: string,
	providerName: string,
	diagnostics: any[],
): void {
	pushDiagnostic(
		ts,
		sf,
		anchor,
		`nestwire: '${providerName}' depends on '${typeText}', which NestJS cannot ` +
			'resolve at runtime — interfaces and primitives are erased and yield no ' +
			'DI token. Annotate the parameter with @Inject(TOKEN) and register TOKEN, ' +
			'or depend on a class instead.',
		diagnostics,
	);
}

/**
 * Checks one constructor parameter against `available`, mirroring Nest's
 * bootstrap resolution:
 *
 * - `@Optional()` → never reported (Nest injects `undefined`);
 * - `@Inject(TOKEN)` → TOKEN must be available;
 * - class / abstract-class type → the class must be available;
 * - any other type (interface / object / primitive / `any`) → unresolvable at
 *   runtime, reported (parity with Nest's "can't resolve dependencies").
 */
function checkParam(
	ts: any,
	checker: any,
	param: any,
	providerName: string,
	available: Set<any>,
	sf: any,
	diagnostics: any[],
): void {
	const { hasInject, injectToken, hasOptional } = readInjectDecorators(
		param,
		ts,
	);
	if (hasOptional) return;

	if (hasInject) {
		const key = resolveTokenKey(ts, checker, injectToken);
		if (key === undefined) return; // token not statically resolvable — skip
		if (!available.has(key)) {
			pushMissing(
				ts,
				sf,
				param,
				tokenDisplayName(injectToken, ts),
				providerName,
				diagnostics,
			);
		}
		return;
	}

	const type = checker.getTypeAtLocation(param);
	const sym = type.getSymbol() || type.aliasSymbol;
	if (sym && sym.flags & ts.SymbolFlags.Class) {
		if (!available.has(sym)) {
			pushMissing(ts, sf, param, sym.getName(), providerName, diagnostics);
		}
		return;
	}
	// Not a class type (interface / object / primitive / any / unknown) — erased
	// at runtime, yields no DI token. Parity error: Nest cannot resolve it at
	// bootstrap either (verified against NestJS 11 "can't resolve dependencies").
	pushUnresolvable(
		ts,
		sf,
		param,
		checker.typeToString(type),
		providerName,
		diagnostics,
	);
}

/** Checks a provider class's constructor parameters. */
function checkConstructorParams(
	ts: any,
	checker: any,
	classNode: any,
	providerName: string,
	available: Set<any>,
	sf: any,
	diagnostics: any[],
): void {
	const ctor = classNode.members.find(
		(m: any) => m.kind === ts.SyntaxKind.Constructor,
	);
	if (!ctor) return;
	for (const param of ctor.parameters) {
		checkParam(ts, checker, param, providerName, available, sf, diagnostics);
	}
}

/**
 * Checks property-based injection (`@Inject(TOKEN) prop`). `@Optional`
 * properties are skipped, mirroring constructor parameters.
 */
function checkInjectableProperties(
	ts: any,
	checker: any,
	classNode: any,
	providerName: string,
	available: Set<any>,
	sf: any,
	diagnostics: any[],
): void {
	for (const member of classNode.members) {
		if (member.kind !== ts.SyntaxKind.PropertyDeclaration) continue;
		const { hasInject, injectToken, hasOptional } = readInjectDecorators(
			member,
			ts,
		);
		if (!hasInject || hasOptional) continue;
		const key = resolveTokenKey(ts, checker, injectToken);
		if (key === undefined) continue;
		if (!available.has(key)) {
			pushMissing(
				ts,
				sf,
				member,
				tokenDisplayName(injectToken, ts),
				providerName,
				diagnostics,
			);
		}
	}
}

/** Validates every provider of one module against the available token set. */
function checkModule(
	ts: any,
	checker: any,
	argNodes: Record<string, any[]>,
	available: Set<any>,
	sf: any,
	diagnostics: any[],
): void {
	for (const el of argNodes.providers || []) {
		// A provider entry is a bare class or a descriptor — the latter written
		// inline or hoisted into a `const` (resolved via providerDescriptor).
		const descriptor = providerDescriptor(el, ts, checker);
		if (!descriptor) {
			// Bare class provider — validate its constructor + injected properties.
			if (ts.isIdentifier(el)) {
				const cls = resolveClassNode(ts, checker, el);
				if (cls) {
					checkConstructorParams(
						ts,
						checker,
						cls,
						el.text,
						available,
						sf,
						diagnostics,
					);
					checkInjectableProperties(
						ts,
						checker,
						cls,
						el.text,
						available,
						sf,
						diagnostics,
					);
				}
			}
			continue;
		}

		const useClass = descriptorInit(descriptor, 'useClass', ts);
		if (useClass) {
			const impl = resolveClassNode(ts, checker, useClass);
			if (impl) {
				checkConstructorParams(
					ts,
					checker,
					impl,
					useClass.getText(),
					available,
					sf,
					diagnostics,
				);
				checkInjectableProperties(
					ts,
					checker,
					impl,
					useClass.getText(),
					available,
					sf,
					diagnostics,
				);
			}
			continue;
		}

		const useExisting = descriptorInit(descriptor, 'useExisting', ts);
		if (useExisting) {
			const key = resolveTokenKey(ts, checker, useExisting);
			if (key !== undefined && !available.has(key)) {
				// Nest attributes an unresolvable `useExisting` to the
				// descriptor's `provide` token — "Nest can't resolve
				// dependencies of the LOGGER" (parity fixture p28) — not to
				// the descriptor kind. Name the same provider the runtime
				// names; fall back to the kind when no `provide` is present.
				const provideNode = descriptorInit(descriptor, 'provide', ts);
				pushMissing(
					ts,
					sf,
					el,
					tokenDisplayName(useExisting, ts),
					provideNode ? tokenDisplayName(provideNode, ts) : 'useExisting',
					diagnostics,
				);
			}
			continue;
		}

		const useFactory = descriptorInit(descriptor, 'useFactory', ts);
		const inject = descriptorInit(descriptor, 'inject', ts);
		if (useFactory && inject && ts.isArrayLiteralExpression(inject)) {
			for (const inj of inject.elements) {
				// inject entries are either a token or `{ token, optional }`
				let tokenNode = inj;
				let optional = false;
				if (ts.isObjectLiteralExpression(inj)) {
					const tok = descriptorInit(inj, 'token', ts);
					const opt = descriptorInit(inj, 'optional', ts);
					if (tok) tokenNode = tok;
					if (opt) optional = opt.getText() === 'true';
				}
				if (optional) continue; // optional factory deps never error
				const key = resolveTokenKey(ts, checker, tokenNode);
				if (key !== undefined && !available.has(key)) {
					pushMissing(
						ts,
						sf,
						inj,
						tokenDisplayName(tokenNode, ts),
						'useFactory',
						diagnostics,
					);
				}
			}
		}
		// useValue has no dependencies to check.
	}
}

/**
 * Computes nestwire DI diagnostics for one SourceFile: for every `@Module`,
 * builds the set of tokens its providers may consume (the `provide` token of
 * each own provider + the effective exports of imported modules, recursively
 * following re-exports), then reports every dependency that set cannot satisfy.
 *
 * Resolution mirrors NestJS bootstrap: a parameter resolves via its class type
 * or an explicit `@Inject(token)`; `@Optional()` parameters are skipped; and a
 * parameter whose type is erased at runtime (interface / object / primitive /
 * `any`) is reported, because Nest cannot resolve it either.
 */
export function computeDiagnostics(
	ts: any,
	program: any,
	sourceFile: any,
): any[] {
	const checker = program.getTypeChecker();
	const diagnostics: any[] = [];
	const modules = findModuleClasses(ts, sourceFile);
	if (modules.length === 0) return diagnostics;

	// Program-wide globals (registerGlobal / isGlobal / @Global) — one pass
	// per program, cached; every module's available set starts from them.
	const ambient = collectGlobalTokens(ts, checker, program);
	for (const { argNodes } of modules) {
		const available = new Set<any>(ambient);
		addOwnProviderTokens(ts, checker, argNodes, available);
		for (const el of argNodes.imports || []) {
			// dynModule (inline / const / forRoot): resolve its exports through
			// the shared token engine — the same `resolveTokenKey` the @Module
			// path uses, so tokens work here exactly like they do there.
			const spec = findDynModuleSpec(ts, checker, el);
			if (spec) {
				const seen = new Set();
				seen.add(spec);
				addExportsToAvailable(
					ts,
					checker,
					dynModuleExportNodes(spec, ts),
					available,
					seen,
				);
				continue;
			}
			// convertModule (or a DynModule too dynamic to trace): read the brand.
			if (addBrandExportTokens(ts, checker, el, available)) continue;
			// Plain @Module class import: resolve it and follow re-exports.
			if (!ts.isIdentifier(el)) continue;
			const mod = resolveClassNode(ts, checker, el);
			if (mod) {
				addEffectiveExportTokens(ts, checker, mod, available, new Set());
			}
		}
		checkModule(ts, checker, argNodes, available, sourceFile, diagnostics);
	}
	return diagnostics;
}
