import { Module, Injectable, Inject } from '@nestjs/common';

// Parity: @Inject token is not registered → Nest fails, plugin reports it.
export const T = 'T';
@Injectable()
export class Consumer {
	constructor(@Inject(T) private x: unknown) {}
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
