/**
 * Realistic NestJS module composition: the declared graph (defineModule)
 * mirrors the runtime @Module classes of a small app. The checker must
 * accept the complete composition and reject every broken edge — with the
 * missing types named at the call site.
 */
import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { defineModule, forRoot, importaArray } from 'nestjs-type-di';
import {
	AppConfig,
	Auth,
	Clock,
	ConsoleLogger,
	DbClient,
	Logger,
	PgClient,
	Repo,
	ServiceWithUnregisteredInterface,
	SystemClock,
} from './fixtures';

/* ===== infra layer ===== */

@Module({
	providers: [PgClient, SystemClock],
	exports: [PgClient, SystemClock],
})
export class InfrastructureModule {}
const infrastructure = defineModule({
	providers: [PgClient, SystemClock],
	exports: [PgClient, SystemClock],
});

@Module({ providers: [ConsoleLogger], exports: [ConsoleLogger] })
export class LoggingModule {}
const logging = defineModule({
	providers: [ConsoleLogger],
	exports: [ConsoleLogger],
});

/* aggregator: re-exports infra + logging (recursive expansion at consumers) */
@Module({
	imports: [InfrastructureModule, LoggingModule],
	exports: [PgClient, SystemClock, ConsoleLogger],
})
export class AllInfraModule {}
const allInfra = defineModule({
	providers: [],
	reexports: [infrastructure, logging],
});

/* ===== domain layer ===== */

@Module({ imports: [InfrastructureModule], providers: [Repo], exports: [Repo] })
export class RepoModule {}
const repoModule = defineModule({
	providers: [Repo],
	imports: [infrastructure],
	exports: [Repo],
});

@Module({
	imports: [RepoModule, LoggingModule],
	providers: [Auth],
	exports: [Auth],
})
export class AuthModule {}
const authModule = defineModule({
	providers: [Auth],
	imports: [repoModule, logging],
	exports: [Auth],
});

/* ===== security layer: factory-provided tokens ===== */

@Injectable()
class TokenService {
	constructor(private readonly clock: Clock) {}
}

@Injectable()
class AuditService {
	constructor(
		private readonly tokens: TokenService,
		private readonly log: Logger,
	) {}
}

const makeToken = (clock: Clock): TokenService => new TokenService(clock);
const makeAudit = (tokens: TokenService, log: Logger): AuditService =>
	new AuditService(tokens, log);

@Module({
	imports: [InfrastructureModule, LoggingModule],
	providers: [],
	exports: [],
})
export class SecurityModule {}
const securityModule = defineModule({
	providers: [
		{ provide: TokenService, useFactory: makeToken, inject: [Clock] },
		{
			provide: AuditService,
			useFactory: makeAudit,
			inject: [TokenService, Logger],
		},
	],
	imports: [infrastructure, logging],
	exports: [TokenService, AuditService],
});

/* ===== api layer ===== */

@Controller('orders')
class OrdersController {
	constructor(
		private readonly repo: Repo,
		private readonly auth: Auth,
	) {}

	@Get()
	list(): boolean {
		void this.repo;
		void this.auth;
		return true;
	}
}

@Injectable()
class ConfigService {
	constructor(
		private readonly config: AppConfig,
		private readonly log: Logger,
	) {}
}

@Injectable()
class AuditSink {
	constructor(private readonly audit: AuditService) {}
}

@Module({
	imports: [RepoModule, AuthModule, SecurityModule, AllInfraModule],
	providers: [],
	exports: [],
})
export class ApiModule {}
const apiModule = defineModule({
	providers: [OrdersController, ConfigService, AuditSink],
	imports: [repoModule, authModule, securityModule, allInfra],
});

/* ===== composition root ===== */

export const needs = importaArray(Clock, DbClient, Logger);

/* ✅ direct coverage */
export const rootDirect = forRoot([infrastructure, logging], needs);

/* ✅ coverage through the recursive re-export chain (allInfra → infra+logging) */
export const rootViaReexport = forRoot([allInfra], needs);

/* ===== broken edges: each one must fail to compile ===== */

/* ❌ forgot the logging import: Logger is unresolvable (repoModule exports only Repo) */
// @ts-expect-error v0: Logger ausente
const authBroken = defineModule({ providers: [Auth], imports: [repoModule] });

/* ❌ forgot to export Repo: repoBroken itself is valid, the error lands downstream */
const repoBroken = defineModule({
	providers: [Repo],
	imports: [infrastructure],
});
// @ts-expect-error v0: Repo ausente via repoBroken
const authOfBrokenRepo = defineModule({
	providers: [Auth],
	imports: [repoBroken, logging],
});

/* ❌ aggregator re-exporting only logging: Repo's deps are unresolvable */
const liteInfra = defineModule({ providers: [], reexports: [logging] });
// @ts-expect-error v0: DbClient | Clock ausentes via liteInfra
const repoViaLite = defineModule({ providers: [Repo], imports: [liteInfra] });

/* ❌ factory inject order diverges from the factory parameters */
// @ts-expect-error v0: inject fora de ordem na factory
const securityBroken = defineModule({
	providers: [
		{ provide: TokenService, useFactory: makeToken, inject: [Clock] },
		{
			provide: AuditService,
			useFactory: makeAudit,
			inject: [Logger, TokenService],
		},
	],
	imports: [infrastructure, logging],
});

/* ❌ composition root without coverage: nobody exports Logger */
// @ts-expect-error v0: Logger não exportado
const rootBroken = forRoot([infrastructure], importaArray(Logger));

/* ❌ interface not declared in TypeDiIgnored (v0 discipline) */
// @ts-expect-error v0: UnregisteredShape não declarado em TypeDiIgnored
const disciplineBroken = defineModule({
	providers: [ServiceWithUnregisteredInterface],
});

/* the broken declarations are compile-time-only; reference them so lint sees usage */
void authBroken;
void repoBroken;
void authOfBrokenRepo;
void repoViaLite;
void securityBroken;
void rootBroken;
void disciplineBroken;
void apiModule;
