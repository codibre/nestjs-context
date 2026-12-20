import { Module, Inject } from './decorators';

export const PROP_TOKEN = 'PROP_TOKEN';

// Property-based injection with an unregistered token → must be reported.
export class Consumer {
	@Inject(PROP_TOKEN) prop: unknown;
}

@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
