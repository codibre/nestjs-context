import { detectTsFlavor } from './detect';
import { analyzeFileWithTs7 } from './ts7';
import { analyzeFileWithTs6 } from './ts6';
import type { AnalyzeOptions, ModuleMeta } from './types';

export type {
	AnalyzeOptions,
	ModuleDiAnalysis,
	ModuleMeta,
	ParamAnalysis,
	ProviderDiAnalysis,
	TokenKind,
	TokenRef,
} from './types';
export { detectTsFlavor, installedTsVersion, projectRequire } from './detect';
export type { TsFlavor } from './detect';
export { analyzeFileWithTs7 } from './ts7';
export { analyzeFileWithTs6, analyzeModuleDiWithTs6 } from './ts6';

/**
 * Reads every `@Module`-decorated class in `filePath` and returns its
 * structured metadata (providers / exports / imports / reexports).
 *
 * The TypeScript flavor is selected by the version installed in `projectDir`
 * (defaults to `process.cwd()`): TypeScript >= 7 uses the native `typescript/sync`
 * client + `typescript/ast`; TypeScript <= 6 uses the traditional in-process API.
 */
export function analyzeFile(
	filePath: string,
	options: AnalyzeOptions = {},
): ModuleMeta[] {
	const flavor = detectTsFlavor(options.projectDir);
	if (flavor === 'ts7') {
		return analyzeFileWithTs7(filePath, options.projectDir);
	}
	return analyzeFileWithTs6(filePath, options.projectDir);
}
