import fs from 'node:fs';
import path from 'node:path';
import { projectRequire } from './detect';
import type {
	ModuleDiAnalysis,
	ModuleMeta,
	ParamAnalysis,
	ProviderDiAnalysis,
	TokenRef,
} from './types';

/* eslint-disable no-bitwise, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return -- The TS API is loaded dynamically (untyped) so this package builds under any TypeScript version and serves both the ts6 and ts7 flavors; every API/node access crosses this intentional dynamic boundary. no-bitwise is off because SymbolFlags checks are inherent bitwise operations. Runtime shape is validated by tests. */

// ---------------------------------------------------------------------------
// Traditional-API helpers (TypeScript <= 6: full compiler on the main export)
// ---------------------------------------------------------------------------

/** Decorators of a class node. TS >= 5 keeps them in `modifiers`; `node.decorators` is undefined. */
function decoratorsOf(classNode: any, ts: any): any[] {
	if (typeof ts.getDecorators === 'function') {
		const found = ts.getDecorators(classNode);
		if (found) return [...found];
	}
	const mods = classNode.modifiers;
	if (!mods) return [];
	return mods.filter((m: any) => m.kind === ts.SyntaxKind.Decorator);
}

function decoratorCalleeName(dec: any, ts: any): string {
	const expr = dec.expression;
	if (!expr) return '';
	return ts.isCallExpression(expr) ? expr.expression.getText() : expr.getText();
}

function unquote(s: string): string {
	if (s.length >= 2 && (s.startsWith("'") || s.startsWith('"'))) {
		return s.slice(1, -1);
	}
	return s;
}

function readDescriptor(obj: any, ts: any): TokenRef {
	const ref: TokenRef = { kind: 'descriptor', raw: obj.getText() };
	for (const prop of obj.properties) {
		if (!ts.isPropertyAssignment(prop)) continue;
		const key = prop.name.getText();
		const init = prop.initializer;
		switch (key) {
			case 'provide':
				ref.provide = init.getText();
				break;
			case 'useClass':
				ref.useClass = init.getText();
				break;
			case 'useExisting':
				ref.useExisting = init.getText();
				break;
			case 'useFactory':
				ref.useFactory = init.getText();
				break;
			case 'inject':
				if (ts.isArrayLiteralExpression(init)) {
					ref.inject = init.elements.map((e: any) => e.getText());
				}
				break;
			default:
				break;
		}
	}
	return ref;
}

function readToken(node: any, ts: any): TokenRef {
	if (ts.isIdentifier(node)) return { kind: 'class', name: node.text };
	if (ts.isStringLiteral(node)) {
		return { kind: 'string', name: unquote(node.text) };
	}
	if (ts.isCallExpression(node)) {
		if (node.expression.getText() === 'forwardRef') {
			const arg = node.arguments[0];
			let target: string | undefined;
			if (
				arg &&
				(ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)) &&
				ts.isIdentifier(arg.body)
			) {
				target = arg.body.text;
			}
			return { kind: 'forwardRef', name: target, raw: node.getText() };
		}
		return { kind: 'unknown', raw: node.getText() };
	}
	if (ts.isObjectLiteralExpression(node)) return readDescriptor(node, ts);
	return { kind: 'unknown', raw: node.getText() };
}

const MODULE_ARRAY_KEYS: Record<
	string,
	'providers' | 'exports' | 'imports' | 'reexports'
> = {
	providers: 'providers',
	exports: 'exports',
	imports: 'imports',
	reexports: 'reexports',
	reExport: 'reexports',
};

function readModuleDecorator(
	dec: any,
	ts: any,
	filePath: string,
	className: string,
): ModuleMeta | null {
	const expr = dec.expression;
	const decoratorName = decoratorCalleeName(dec, ts);
	const meta: ModuleMeta = {
		filePath,
		className,
		decoratorName,
		providers: [],
		exports: [],
		imports: [],
		reexports: [],
	};
	if (!expr || !ts.isCallExpression(expr)) return meta;
	const arg0 = expr.arguments[0];
	if (!arg0 || !ts.isObjectLiteralExpression(arg0)) return meta;
	for (const prop of arg0.properties) {
		if (!ts.isPropertyAssignment(prop)) continue;
		const target = MODULE_ARRAY_KEYS[prop.name.getText()];
		const init = prop.initializer;
		if (!target || !init || !ts.isArrayLiteralExpression(init)) continue;
		meta[target] = init.elements.map((e: any) => readToken(e, ts));
	}
	return meta;
}

/**
 * TS 6 flavor — decorator reading: parses `filePath` with the project's
 * traditional TypeScript API and extracts every `@Module`-decorated class's
 * metadata. Produces the same `ModuleMeta` shape as the ts7 flavor.
 */
export function analyzeFileWithTs6(
	filePath: string,
	projectDir?: string,
): ModuleMeta[] {
	const ts = projectRequire(projectDir)('typescript');
	const resolved = path.resolve(filePath);
	const sourceText = fs.readFileSync(resolved, 'utf8');
	const sf = ts.createSourceFile(
		resolved,
		sourceText,
		ts.ScriptTarget.Latest,
		true,
	);

	const modules: ModuleMeta[] = [];
	const visit = (node: any): void => {
		if (ts.isClassDeclaration(node)) {
			const className = node.name ? node.name.text : '';
			for (const dec of decoratorsOf(node, ts)) {
				const meta = readModuleDecorator(dec, ts, resolved, className);
				if (meta) modules.push(meta);
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return modules;
}

// ---------------------------------------------------------------------------
// Type-aware DI analysis — parameter classification
// ---------------------------------------------------------------------------

/**
 * Finds the `@Module` classes in `filePath`, then for every provider with a
 * resolvable constructor, classifies each parameter using the type checker:
 *
 * - **class / abstract class** → `injectable` (must be provided or imported);
 * - **interface / object / primitive / any** → `ignored` (not a class
 *   injection token).
 *
 * `ignored` classifies "not a resolvable class token" — it is NOT a verdict
 * that the parameter is harmless. A bare interface is erased at runtime, so
 * NestJS fails to bootstrap it; the plugin (`nestwire/plugin`) is the validator
 * that reports such parameters as unresolvable. This analyzer is a same-file
 * classifier.
 *
 * NOTE (scope): providers are resolved within the same file. Cross-file /
 * cross-module resolution (imported providers, recursive re-exports) and the
 * full "is it actually provided?" graph check are the next increment.
 */
export function analyzeModuleDiWithTs6(
	filePath: string,
	projectDir?: string,
): ModuleDiAnalysis[] {
	const ts = projectRequire(projectDir)('typescript');
	const resolved = path.resolve(filePath);
	const program = ts.createProgram([resolved], {
		noEmit: true,
		target: ts.ScriptTarget.Latest,
		module: ts.ModuleKind.CommonJS,
	});
	const checker = program.getTypeChecker();
	const sf = program.getSourceFile(resolved);
	if (!sf) return [];

	// Index same-file classes by name (provider resolution within the file).
	const classesByName = new Map<string, any>();
	const indexClasses = (node: any): void => {
		if (ts.isClassDeclaration(node) && node.name) {
			classesByName.set(node.name.text, node);
		}
		ts.forEachChild(node, indexClasses);
	};
	indexClasses(sf);

	const classify = (param: any): ParamAnalysis => {
		const type = checker.getTypeAtLocation(param);
		const sym = type.getSymbol() || type.aliasSymbol;
		const flags = sym ? sym.flags : 0;
		const name = param.name ? param.name.getText() : '?';
		const typeText = checker.typeToString(type);
		if (flags & ts.SymbolFlags.Class) {
			return { name, typeText, verdict: 'injectable', reason: 'class' };
		}
		if (flags & ts.SymbolFlags.Interface) {
			return { name, typeText, verdict: 'ignored', reason: 'interface' };
		}
		return { name, typeText, verdict: 'ignored', reason: 'primitive' };
	};

	const results: ModuleDiAnalysis[] = [];
	const visit = (node: any): void => {
		if (ts.isClassDeclaration(node) && node.name) {
			for (const dec of decoratorsOf(node, ts)) {
				if (decoratorCalleeName(dec, ts) !== 'Module') continue;
				const expr = dec.expression;
				const arg0 =
					expr && ts.isCallExpression(expr) ? expr.arguments[0] : null;
				if (!arg0 || !ts.isObjectLiteralExpression(arg0)) continue;
				const providersProp = arg0.properties.find(
					(p: any) =>
						ts.isPropertyAssignment(p) && p.name.getText() === 'providers',
				);
				if (
					!providersProp ||
					!ts.isArrayLiteralExpression(providersProp.initializer)
				) {
					continue;
				}

				const providerAnalyses: ProviderDiAnalysis[] = [];
				for (const el of providersProp.initializer.elements) {
					let classNode: any = null;
					let providerName = '';
					if (ts.isIdentifier(el)) {
						providerName = el.text;
						classNode = classesByName.get(el.text) ?? null;
					} else if (ts.isObjectLiteralExpression(el)) {
						const provideProp = el.properties.find(
							(p: any) =>
								ts.isPropertyAssignment(p) && p.name.getText() === 'provide',
						);
						providerName = provideProp
							? provideProp.initializer.getText()
							: '?';
						const useClassProp = el.properties.find(
							(p: any) =>
								ts.isPropertyAssignment(p) && p.name.getText() === 'useClass',
						);
						if (useClassProp && ts.isIdentifier(useClassProp.initializer)) {
							classNode =
								classesByName.get(useClassProp.initializer.text) ?? null;
						}
					}
					if (!classNode) continue; // useValue / useFactory / forwardRef — no ctor to inspect yet
					const ctor = classNode.members.find(
						(m: any) => m.kind === ts.SyntaxKind.Constructor,
					);
					const params: ParamAnalysis[] = ctor
						? ctor.parameters.map(classify)
						: [];
					providerAnalyses.push({ provider: providerName, params });
				}
				results.push({
					filePath: resolved,
					moduleClass: node.name.text,
					providers: providerAnalyses,
				});
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return results;
}
