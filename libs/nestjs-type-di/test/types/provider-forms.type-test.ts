import { defineModule } from 'nestjs-type-di';
import { DbClient, PgClient, Repo, SystemClock } from './fixtures';

/* ---------- domínio local ---------- */

abstract class CacheClient {
	abstract get(key: string): unknown;
}

class RedisCache extends CacheClient {
	get(_key: string): unknown {
		return null;
	}
}

class CacheService {
	constructor(private readonly cache: CacheClient) {}
}

class ConfigToken {
	readonly _marker = 'ConfigToken';
}

class RepoAliasToken {
	readonly _marker = 'RepoAliasToken';
}

class NeedsMissing {
	constructor(private readonly db: DbClient) {}
}

class NeedsConfig {
	constructor(private readonly config: ConfigToken) {}
}

/* ===== useClass ===== */

// ✅ o construtor de Impl é validado; o token fica disponível para CacheService
export const useClassOk = defineModule({
	providers: [{ provide: CacheClient, useClass: RedisCache }, CacheService],
});

// ✅ cadeia completa: token DbClient → PgClient, Repo consome DbClient + Clock
export const useClassChain = defineModule({
	providers: [SystemClock, { provide: DbClient, useClass: PgClient }, Repo],
});

// ❌ construtor de Impl com dependência não resolvível
// @ts-expect-error v0: DbClient não resolvível para o impl do useClass
export const useClassBad = defineModule({
	providers: [{ provide: ConfigToken, useClass: NeedsMissing }],
});

/* ===== useValue ===== */

// ✅ aceito e NÃO validado — o valor é irrelevante para o checker
export const useValueOk = defineModule({
	providers: [{ provide: ConfigToken, useValue: 'not-an-instance' }],
});

// ✅ useValue disponibiliza o token para um consumidor
export const useValueConsumer = defineModule({
	providers: [{ provide: ConfigToken, useValue: {} }, NeedsConfig],
});

/* ===== useExisting ===== */

// ✅ alvo resolvível (Repo provido no módulo); token aliasado
export const useExistingOk = defineModule({
	providers: [
		PgClient,
		SystemClock,
		Repo,
		{ provide: RepoAliasToken, useExisting: Repo },
	],
});

// ❌ alvo do useExisting não resolvível no módulo
// @ts-expect-error v0: alvo do useExisting (Repo) não resolvível
export const useExistingBad = defineModule({
	providers: [{ provide: RepoAliasToken, useExisting: Repo }],
});
