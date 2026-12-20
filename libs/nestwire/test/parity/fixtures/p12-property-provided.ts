import { Module, Injectable, Inject } from '@nestjs/common';

// Parity: property injection whose token IS provided → OK.
export const P = 'P';
@Injectable()
export class Consumer {
	@Inject(P) prop: unknown;
}
@Module({ providers: [Consumer, { provide: P, useValue: 'v' }], exports: [] })
export class AppModule {}
