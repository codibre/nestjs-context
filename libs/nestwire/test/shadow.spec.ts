import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Issue #29 packaging + drift guards for the type-level shadow. The shadow
 * duplicates two facts that must not drift: the brand property name (the
 * engine reads it from `dyn-module.ts`'s `DynModule`) and the re-export of
 * the real surface. These tests fail loudly when either side moves.
 */
const libRoot = path.resolve(__dirname, '..');
const shadowPath = path.join(libRoot, 'types', 'nestjs-config.d.ts');

describe('shadow (issue #29): brand drift guard + packaging', () => {
	test('the shadow brand matches the DynModule brand the engine reads', () => {
		const shadow = fs.readFileSync(shadowPath, 'utf8');
		const dyn = fs.readFileSync(
			path.join(libRoot, 'src', 'dyn-module.ts'),
			'utf8',
		);
		const engineBrand = /readonly (__nestwireExports__)\s*:/.exec(dyn)?.[1];
		expect(engineBrand).toBe('__nestwireExports__');
		expect(shadow).toContain(`readonly ${engineBrand}:`);
		// The engine constant and the dyn-module brand must agree too.
		const diagnostics = fs.readFileSync(
			path.join(libRoot, 'src', 'plugin', 'diagnostics.ts'),
			'utf8',
		);
		expect(diagnostics).toContain(
			`const DYN_MODULE_EXPORTS = '${engineBrand}'`,
		);
	});

	test('the shadow re-exports the real surface and re-types only ConfigModule', () => {
		const shadow = fs.readFileSync(shadowPath, 'utf8');
		expect(shadow).toContain("export * from '@nestjs/config/real'");
		expect(shadow).toContain('export declare class ConfigModule');
		// ConfigService must flow through the star re-export (full fidelity),
		// not be re-declared here.
		expect(shadow).not.toMatch(/declare class ConfigService/);
	});

	test('the package ships the types directory through the exports map', () => {
		const pkg = require(path.join(libRoot, 'package.json')) as {
			files: string[];
			exports: Record<string, string>;
		};
		expect(pkg.files).toContain('types');
		expect(pkg.exports['./types/*']).toBe('./types/*');
	});
});
