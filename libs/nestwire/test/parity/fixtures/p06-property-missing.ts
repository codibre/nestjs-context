import { Module, Injectable, Inject } from '@nestjs/common';

// Parity: property injection with an unregistered token → Nest fails, plugin
// reports it.
export const P = 'P';
@Injectable()
export class Consumer {
	@Inject(P) prop: unknown;
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
