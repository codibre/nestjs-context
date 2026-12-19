import { defineModule, EffectiveExports, ModuleDecl } from 'nestjs-type-di';
import {
	Auth,
	ConsoleLogger,
	Equal,
	Expect,
	PgClient,
	Repo,
	SystemClock,
} from './fixtures';

const loggerMod = defineModule({
	providers: [ConsoleLogger],
	exports: [ConsoleLogger],
});
const dbMod = defineModule({
	providers: [PgClient, SystemClock],
	exports: [PgClient, SystemClock],
});

/* reexport: infra não exporta nada próprio, mas reexporta loggerMod e dbMod */
export const infra = defineModule({
	providers: [],
	reexports: [loggerMod, dbMod],
});

/* ✅ Repo/Auth resolvíveis através da cadeia de reexport (expansão recursiva) */
export const app = defineModule({ providers: [Repo, Auth], imports: [infra] });

/* ✅ cadeia de cadeias: shell reexporta infra (que reexporta dbMod/loggerMod) */
export const shell = defineModule({ providers: [], reexports: [infra] });
export const app2 = defineModule({ providers: [Repo], imports: [shell] });

/* ❌ quebra de cadeia: loggerMod não exporta Repo */
// @ts-expect-error v0: Repo não exportado por loggerMod
export const broken = defineModule({ providers: [Repo], imports: [loggerMod] });

/* ===== asserções em nível de tipo: expansão recursiva + dedupe de diamante ===== */

type D = ModuleDecl<readonly [], readonly [typeof ConsoleLogger], readonly []>;
type B = ModuleDecl<readonly [], readonly [], readonly [D]>;
type C = ModuleDecl<readonly [], readonly [], readonly [D]>;
type A = ModuleDecl<readonly [], readonly [], readonly [B, C]>;

type _diamond = Expect<Equal<EffectiveExports<A>, ConsoleLogger>>;
type _chain = Expect<
	Equal<EffectiveExports<typeof shell>, ConsoleLogger | PgClient | SystemClock>
>;
type _ownOnly = Expect<
	Equal<EffectiveExports<typeof dbMod>, PgClient | SystemClock>
>;
