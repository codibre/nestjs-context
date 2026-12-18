import { defineModule, IsIgnored } from 'nestjs-type-di';
import {
	AppConfig,
	Clock,
	DbClient,
	Equal,
	Expect,
	PgClient,
	RetryOptions,
	ServiceWithIgnorableParams,
	ServiceWithUnregisteredInterface,
} from './fixtures';

/* ✅ auto-ignorados (primitivo, array, function) + registro declarado
   (interface AppConfig, alias RetryOptions, built-in Map<string, string>) */
export const ok = defineModule({
	providers: [ServiceWithIgnorableParams, PgClient],
});

/* ===== IsIgnored: auto-ignoráveis ===== */
type _a1 = Expect<Equal<IsIgnored<string>, true>>;
type _a2 = Expect<Equal<IsIgnored<string[]>, true>>;
type _a3 = Expect<Equal<IsIgnored<() => void>, true>>;
type _a4 = Expect<Equal<IsIgnored<any>, true>>;
type _a5 = Expect<Equal<IsIgnored<unknown>, true>>;

/* ===== IsIgnored: registro declarado (disciplina v0) ===== */
type _b1 = Expect<Equal<IsIgnored<AppConfig>, true>>;
type _b2 = Expect<Equal<IsIgnored<RetryOptions>, true>>;
type _b3 = Expect<Equal<IsIgnored<Map<string, string>>, true>>;

/* ===== IsIgnored: classes reais são checadas ===== */
type _c1 = Expect<Equal<IsIgnored<Clock>, false>>;
type _c2 = Expect<Equal<IsIgnored<DbClient>, false>>;

/* ❌ interface não registrada: a disciplina v0 exige declará-la em TypeDiIgnored */
// @ts-expect-error v0: UnregisteredShape não declarado em TypeDiIgnored
export const err = defineModule({
	providers: [ServiceWithUnregisteredInterface, PgClient],
});
