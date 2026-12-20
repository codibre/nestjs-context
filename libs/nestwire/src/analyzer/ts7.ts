import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectRequire } from './detect';
import type { ModuleMeta, TokenRef } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return -- The TS API is loaded dynamically (untyped) so this package builds under any TypeScript version and serves both the ts6 and ts7 flavors; every API/node access crosses this intentional dynamic boundary. Runtime shape is validated by tests. */

/** Best-effort source text for a remote AST node. */
function text(node: any): string {
	if (!node) return '';
	for (const m of ['getText', 'getString', '__print']) {
		try {
			if (typeof node[m] === 'function') {
				const r = node[m]();
				if (typeof r === 'string') return r;
			}
		} catch {
			/* try the next accessor */
		}
	}
	return '';
}

function childCount(node: any): number {
	try {
		return typeof node.getChildCount === 'function' ? node.getChildCount() : 0;
	} catch {
		return 0;
	}
}

function childAt(node: any, i: number): any {
	try {
		return node.getChildAt(i);
	} catch {
		return null;
	}
}

/** Iterates a remote node-list (statements, properties, elements, ...). */
function listOf(listNode: any): { length: number; at: (i: number) => any } {
	if (!listNode) return { length: 0, at: () => null };
	if (typeof listNode.length === 'number') {
		return { length: listNode.length, at: (i: number) => listNode[i] };
	}
	// Fallback: treat the owner node's children as the list.
	return { length: 0, at: () => null };
}

function isDecorator(ast: any, node: any): boolean {
	return (
		!!node &&
		(node.kind === ast.SyntaxKind.Decorator ||
			(ast.isDecorator && ast.isDecorator(node) === true))
	);
}

/** Upper bound for the recursive decorator child-scan (guards deep/cyclic ASTs). */
const MAX_DECORATOR_SCAN_DEPTH = 8;

function collectDecorators(
	node: any,
	ast: any,
	depth: number,
	out: any[],
): void {
	if (depth > MAX_DECORATOR_SCAN_DEPTH) return;
	const cc = childCount(node);
	for (let i = 0; i < cc; i++) {
		const c = childAt(node, i);
		if (!c) continue;
		if (isDecorator(ast, c)) out.push(c);
		collectDecorators(c, ast, depth + 1, out);
	}
}

/** Collects Decorator nodes from a declaration. Prefers `.modifiers`, falls back to a child scan. */
function findDecorators(node: any, ast: any): any[] {
	const out: any[] = [];
	try {
		const mods = node.modifiers;
		if (mods && typeof mods.length === 'number') {
			for (let i = 0; i < mods.length; i++) {
				const m = mods[i];
				if (isDecorator(ast, m)) out.push(m);
			}
			if (out.length > 0) return out;
		}
	} catch {
		/* fall through to the recursive scan */
	}
	collectDecorators(node, ast, 0, out);
	return out;
}

function readClassName(cls: any, ast: any): string {
	try {
		if (cls.name) return text(cls.name);
	} catch {
		/* fall back to a child scan */
	}
	const cc = childCount(cls);
	for (let i = 0; i < cc; i++) {
		const c = childAt(cls, i);
		if (c && c.kind === ast.SyntaxKind.Identifier) return text(c);
	}
	return '';
}

function unquote(s: string): string {
	if (s.length >= 2 && (s.startsWith("'") || s.startsWith('"'))) {
		return s.slice(1, -1);
	}
	return s;
}

/** `forwardRef(() => Target)` → "Target" (best effort). */
function forwardRefTarget(call: any, ast: any): string | undefined {
	try {
		const args = call.arguments;
		const fn = args && typeof args.length === 'number' ? args[0] : null;
		const body = fn && fn.body;
		if (body && body.kind === ast.SyntaxKind.Identifier) return text(body);
	} catch {
		/* ignore */
	}
	return undefined;
}

function readDescriptor(obj: any): TokenRef {
	const ref: TokenRef = { kind: 'descriptor', raw: text(obj) };
	const props = listOf(obj.properties);
	for (let i = 0; i < props.length; i++) {
		const p = props.at(i);
		if (!p) continue;
		const key = p.name ? text(p.name) : '';
		const init = p.initializer;
		if (!key || !init) continue;
		switch (key) {
			case 'provide':
				ref.provide = text(init);
				break;
			case 'useClass':
				ref.useClass = text(init);
				break;
			case 'useExisting':
				ref.useExisting = text(init);
				break;
			case 'useFactory':
				ref.useFactory = text(init);
				break;
			case 'inject': {
				const injects: string[] = [];
				const elems = listOf(init.elements);
				for (let j = 0; j < elems.length; j++) injects.push(text(elems.at(j)));
				ref.inject = injects;
				break;
			}
			default:
				break;
		}
	}
	return ref;
}

function readToken(node: any, ast: any): TokenRef {
	if (!node) return { kind: 'unknown' };
	const SK = ast.SyntaxKind;
	switch (node.kind) {
		case SK.Identifier:
			return { kind: 'class', name: text(node) };
		case SK.StringLiteral:
			return { kind: 'string', name: unquote(text(node)) };
		case SK.CallExpression: {
			const callee = node.expression ? text(node.expression) : '';
			if (callee === 'forwardRef') {
				return {
					kind: 'forwardRef',
					name: forwardRefTarget(node, ast),
					raw: text(node),
				};
			}
			return { kind: 'unknown', raw: text(node) };
		}
		case SK.ObjectLiteralExpression:
			return readDescriptor(node);
		default:
			return { kind: 'unknown', raw: text(node) };
	}
}

function readTokenList(arrayNode: any, ast: any): TokenRef[] {
	const out: TokenRef[] = [];
	if (!arrayNode) return out;
	const elems = listOf(arrayNode.elements);
	for (let i = 0; i < elems.length; i++) out.push(readToken(elems.at(i), ast));
	return out;
}

const MODULE_ARRAY_KEYS: Record<
	string,
	keyof Pick<ModuleMeta, 'providers' | 'exports' | 'imports' | 'reexports'>
> = {
	providers: 'providers',
	exports: 'exports',
	imports: 'imports',
	reexports: 'reexports',
	reExport: 'reexports',
};

/** Reads one `@Module(...)` decorator into ModuleMeta (null if not a module call we understand). */
function readModuleDecorator(
	dec: any,
	ast: any,
	filePath: string,
	className: string,
): ModuleMeta | null {
	const expr = dec.expression; // CallExpression `Module({...})` or Identifier `Module`
	const decoratorName = expr
		? expr.kind === ast.SyntaxKind.CallExpression
			? text(expr.expression)
			: text(expr)
		: '';
	const meta: ModuleMeta = {
		filePath,
		className,
		decoratorName,
		providers: [],
		exports: [],
		imports: [],
		reexports: [],
	};
	if (!expr || expr.kind !== ast.SyntaxKind.CallExpression) return meta; // bare `@Module`
	const args = listOf(expr.arguments);
	const arg0 = args.at(0);
	if (!arg0 || arg0.kind !== ast.SyntaxKind.ObjectLiteralExpression) {
		return meta;
	} // `@Module(opts)` non-literal
	const props = listOf(arg0.properties);
	for (let i = 0; i < props.length; i++) {
		const p = props.at(i);
		if (!p) continue;
		const key = p.name ? text(p.name) : '';
		const target = MODULE_ARRAY_KEYS[key];
		const init = p.initializer;
		if (
			!target ||
			!init ||
			init.kind !== ast.SyntaxKind.ArrayLiteralExpression
		) {
			continue;
		}
		meta[target] = readTokenList(init, ast);
	}
	return meta;
}

/**
 * TS 7 flavor: parses `filePath` with the project's native TypeScript (loaded
 * from `projectDir`) and extracts every `@Module`-decorated class's metadata.
 */
export function analyzeFileWithTs7(
	filePath: string,
	projectDir?: string,
): ModuleMeta[] {
	const req = projectRequire(projectDir);
	const sync = req('typescript/sync');
	const ast = req('typescript/ast');

	const resolved = path.resolve(filePath);
	const api = new sync.API();
	const program = api.createProgram(
		[{ uri: pathToFileURL(resolved).href }],
		{},
	);
	const sf = program.getSourceFile(resolved);
	if (!sf) return [];

	const modules: ModuleMeta[] = [];
	const stmts = listOf(sf.statements);
	for (let i = 0; i < stmts.length; i++) {
		const stmt = stmts.at(i);
		if (!stmt || stmt.kind !== ast.SyntaxKind.ClassDeclaration) continue;
		const className = readClassName(stmt, ast);
		for (const dec of findDecorators(stmt, ast)) {
			const meta = readModuleDecorator(dec, ast, resolved, className);
			if (meta) modules.push(meta);
		}
	}
	return modules;
}
