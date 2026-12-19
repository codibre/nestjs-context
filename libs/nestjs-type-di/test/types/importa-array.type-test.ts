import { defineModule, forRoot, importaArray } from 'nestjs-type-di';
import {
	Clock,
	ConsoleLogger,
	DbClient,
	Logger,
	PgClient,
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
const infra = defineModule({ providers: [], reexports: [loggerMod, dbMod] });

const needs = importaArray(Clock, DbClient);

/* ✅ dbMod cobre os requisitos diretamente */
export const r1 = forRoot([dbMod], needs);

/* ✅ coberto através do reexport recursivo (infra → dbMod/loggerMod) */
export const r2 = forRoot([infra], needs);

/* ✅ grupo de módulos cobre requisitos distintos */
export const r3 = forRoot([loggerMod, dbMod], importaArray(Logger, Clock));

/* ❌ dbMod não exporta Logger */
// @ts-expect-error v0: Logger não exportado
export const err1 = forRoot([dbMod], importaArray(Logger));

/* ❌ grupo não cobre DbClient */
// @ts-expect-error v0: DbClient não exportado
export const err2 = forRoot([loggerMod], needs);
