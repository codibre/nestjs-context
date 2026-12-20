import { Module, Inject } from './decorators';

export const MISSING_TOKEN = 'MISSING_TOKEN';

// @Inject token that no provider registers → must be reported.
export class Repo {
	constructor(@Inject(MISSING_TOKEN) private x: any) {}
}

@Module({ providers: [Repo], exports: [] })
export class AppModule {}
