import { defineModule, MissingFor } from 'nestjs-type-di';
import {
	Auth,
	Clock,
	ConsoleLogger,
	DbClient,
	Equal,
	Expect,
	PgClient,
	Repo,
	SystemClock,
} from './fixtures';

/* ✅ completo: tudo que os construtores pedem está nos providers */
export const ok1 = defineModule({ providers: [PgClient, SystemClock, Repo] });

/* ✅ completo via import */
export const core = defineModule({
	providers: [PgClient, SystemClock],
	exports: [PgClient, SystemClock],
});
export const ok2 = defineModule({ providers: [Repo], imports: [core] });

/* ✅ módulo a módulo: Auth pede Repo (local) + Logger (exportado por infra) */
export const infra = defineModule({
	providers: [ConsoleLogger],
	exports: [ConsoleLogger],
});
export const ok3 = defineModule({
	providers: [Repo, Auth],
	imports: [core, infra],
});

/* ✅ auto-dependência e classe sem dependências */
export class Selfish {
	constructor(
		public me: Selfish,
		public db: DbClient,
	) {}
}
export class Leaf {
	readonly _marker = 'Leaf';
}
export const ok4 = defineModule({ providers: [Selfish, Leaf, PgClient] });

/* ❌ DbClient e Clock não providos nem importados */
// @ts-expect-error v0: dependências ausentes
export const err1 = defineModule({ providers: [Repo] });

/* ❌ Logger não provido nem importado */
// @ts-expect-error v0: dependências ausentes
export const err2 = defineModule({ providers: [Repo, Auth], imports: [core] });

/* ===== asserções em nível de tipo ===== */

type _t1 = Expect<
	Equal<MissingFor<typeof Repo, PgClient | SystemClock>, never>
>;
type _t2 = Expect<Equal<MissingFor<typeof Repo, never>, DbClient | Clock>>;
type _t3 = Expect<Equal<MissingFor<typeof Leaf, never>, never>>;
