import { defineModule } from 'nestjs-type-di';
import {
	Auth,
	Clock,
	ConsoleLogger,
	DbClient,
	Logger,
	PgClient,
	Repo,
	SystemClock,
} from './fixtures';

const makeRepo = (db: DbClient, clock: Clock): Repo => new Repo(db, clock);
const mkAuth = (repo: Repo, log: Logger): Auth => new Auth(repo, log);

const infra = defineModule({
	providers: [ConsoleLogger],
	exports: [ConsoleLogger],
});

/* ✅ inject resolvível + match posicional com os parâmetros da factory */
export const ok1 = defineModule({
	providers: [
		PgClient,
		SystemClock,
		{ provide: Repo, useFactory: makeRepo, inject: [DbClient, Clock] },
	],
});

/* ✅ a instância provida pela factory fica disponível para o resto do módulo */
export const ok2 = defineModule({
	providers: [
		PgClient,
		SystemClock,
		{ provide: Repo, useFactory: makeRepo, inject: [DbClient, Clock] },
		Auth,
	],
	imports: [infra],
});

/* ❌ entrada de inject não resolvível (Logger indisponível) */
// @ts-expect-error v0: Logger não resolvível para inject
export const err1 = defineModule({
	providers: [
		PgClient,
		SystemClock,
		{ provide: Repo, useFactory: makeRepo, inject: [DbClient, Clock] },
		{ provide: Auth, useFactory: mkAuth, inject: [Repo, Logger] },
	],
});

/* ❌ ordem de inject diverge dos parâmetros da factory */
const makeRepoSwapped = (db: DbClient, clock: Clock): Repo =>
	new Repo(db, clock);
// @ts-expect-error v0: inject fora de ordem
export const err2 = defineModule({
	providers: [
		PgClient,
		SystemClock,
		{ provide: Repo, useFactory: makeRepoSwapped, inject: [Clock, DbClient] },
	],
});

/* ❌ inject maior que os parâmetros da factory */
const makePg = (): PgClient => new PgClient();
// @ts-expect-error v0: inject maior que params
export const err3 = defineModule({
	providers: [
		{ provide: PgClient, useFactory: makePg, inject: [DbClient, Clock] },
	],
});
