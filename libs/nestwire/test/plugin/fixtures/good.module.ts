import { Module, Inject, Optional } from './decorators';
import { AppConfig, Clock, DbClient, RetryOptions } from './types';

export const CFG_TOKEN = 'CFG_TOKEN';

export class Repo {
	constructor(
		private db: DbClient, // abstract class, provided
		@Inject(CFG_TOKEN) private cfg: AppConfig, // token provided → resolves
		private clock: Clock, // class, provided
		@Optional() private retries?: RetryOptions, // optional → never reported
	) {}
}

@Module({
	providers: [
		Repo,
		DbClient,
		Clock,
		{ provide: CFG_TOKEN, useValue: { url: 'example' } },
	],
	exports: [],
})
export class AppModule {}
