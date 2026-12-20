import { Module, Injectable, Inject } from '@nestjs/common';

// Parity: multi-provider injection. `multi: true` aggregates several providers
// under one token into an array. Nest supports it at runtime; the field is not
// in @nestjs/common's provider types, so the providers are declared as variables
// (sidesteps the excess-property check without lying about types).
export const ITEMS = 'ITEMS';
@Injectable()
export class Consumer {
	constructor(@Inject(ITEMS) private items: unknown[]) {}
}
const multiA = { provide: ITEMS, useValue: 'a', multi: true };
const multiB = { provide: ITEMS, useValue: 'b', multi: true };
@Module({ providers: [Consumer, multiA, multiB], exports: [] })
export class AppModule {}
