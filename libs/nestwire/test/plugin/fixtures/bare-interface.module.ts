import { Module } from './decorators';
import { AppConfig, RetryOptions } from './types';

// Parity fixture: bare interface parameters (no @Inject) are erased at runtime
// and yield no DI token — NestJS fails to resolve them at bootstrap, so the
// plugin must report them too.
export class Repo {
	constructor(
		private cfg: AppConfig,
		private retries: RetryOptions,
	) {}
}

@Module({ providers: [Repo], exports: [] })
export class AppModule {}
