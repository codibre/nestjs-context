/* Shared domain + v0 discipline declarations for the type tests. */

export type Expect<T extends true> = T;

export type Equal<A, B> =
	(<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
		? true
		: false;

export abstract class Clock {
	abstract now(): number;
}

export class SystemClock extends Clock {
	now(): number {
		return Date.now();
	}
}

export abstract class DbClient {
	abstract query(sql: string): unknown;
}

export class PgClient extends DbClient {
	query(_sql: string): unknown {
		return null;
	}
}

export abstract class Logger {
	abstract log(msg: string): void;
}

export class ConsoleLogger extends Logger {
	log(msg: string): void {
		console.log(msg);
	}
}

export class Repo {
	constructor(
		private readonly db: DbClient,
		private readonly clock: Clock,
	) {}
}

export class Auth {
	constructor(
		private readonly repo: Repo,
		private readonly log: Logger,
	) {}
}

/* --- types that cannot be injection symbols (v0 discipline) --- */

export interface AppConfig {
	url: string;
	retries: number;
}

export type RetryOptions = { maxAttempts: number };

export interface UnregisteredShape {
	whatever: string;
}

export class ServiceWithIgnorableParams {
	constructor(
		public cfg: AppConfig,
		public opts: RetryOptions,
		public cache: Map<string, string>,
		public name: string,
		public hooks: Array<() => void>,
		public fn: (x: number) => number,
		public db: DbClient,
	) {}
}

export class ServiceWithUnregisteredInterface {
	constructor(
		public shape: UnregisteredShape,
		public db: DbClient,
	) {}
}

/* Declared discipline: these types are ignored by the checker. */
declare module 'nestjs-type-di' {
	interface TypeDiIgnored {
		appConfig: AppConfig;
		retryOptions: RetryOptions;
		stringCache: Map<string, string>;
	}
}
