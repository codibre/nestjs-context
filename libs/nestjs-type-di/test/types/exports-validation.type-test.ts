import { defineModule } from 'nestjs-type-di';
import {
	Clock,
	ConsoleLogger,
	DbClient,
	Logger,
	PgClient,
	Repo,
	SystemClock,
} from './fixtures';

function makeRepo(db: DbClient, clock: Clock): Repo {
	return new Repo(db, clock);
}

/* ===== positives: exports only reference tokens the module provides ===== */

/* ✅ bare class: the class itself is the token (exporting a subset) */
export const okBare = defineModule({
	providers: [PgClient, SystemClock, Repo],
	exports: [Repo],
});

/* ✅ descriptor tokens: useClass contributes its `provide` token */
export const okUseClass = defineModule({
	providers: [{ provide: DbClient, useClass: PgClient }, SystemClock],
	exports: [DbClient, SystemClock],
});

/* ✅ useValue contributes its `provide` token */
export const okUseValue = defineModule({
	providers: [{ provide: Logger, useValue: new ConsoleLogger() }],
	exports: [Logger],
});

/* ✅ useFactory token; inject validated like constructor params */
export const okUseFactory = defineModule({
	providers: [
		PgClient,
		SystemClock,
		{ provide: Repo, useFactory: makeRepo, inject: [DbClient, Clock] },
	],
	exports: [Repo],
});

/* ✅ exports omitted entirely */
export const okNoExports = defineModule({ providers: [PgClient] });

/* ===== negatives ===== */

const dbMod = defineModule({
	providers: [PgClient, SystemClock],
	exports: [PgClient, SystemClock],
});

/* ❌ phantom export: a token the module does not provide */
// @ts-expect-error v0: SystemClock is not provided by this module
export const phantom = defineModule({
	providers: [PgClient],
	exports: [SystemClock],
});

/* ❌ exporting the impl class instead of the `provide` token */
// @ts-expect-error v0: PgClient is the useClass impl; the token is DbClient
export const implExport = defineModule({
	providers: [{ provide: DbClient, useClass: PgClient }],
	exports: [PgClient],
});

/* ❌ exporting a base type when the provided token is the subclass */
// @ts-expect-error v0: the module provides PgClient, not DbClient
export const baseExport = defineModule({
	providers: [PgClient],
	exports: [DbClient],
});

/* ❌ modules cannot be listed in exports — reexports is the only path */
export const moduleInExports = defineModule({
	providers: [],
	// @ts-expect-error v0: exports takes tokens, not modules
	exports: [dbMod],
});

/* ❌ cherry-picking an imported module's providers into exports */
// @ts-expect-error v0: those tokens come from dbMod — reexport the module
export const cherryPick = defineModule({
	providers: [],
	imports: [dbMod],
	exports: [PgClient, SystemClock],
});

/* ❌ both error channels fire together */
// @ts-expect-error v0: Repo deps missing AND PgClient not provided
export const bothBroken = defineModule({
	providers: [Repo],
	exports: [PgClient],
});

/* ✅ the supported way to expose another module's providers */
export const reexportOk = defineModule({
	providers: [],
	imports: [dbMod],
	reexports: [dbMod],
});
