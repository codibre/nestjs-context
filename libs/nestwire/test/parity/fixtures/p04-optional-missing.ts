import { Module, Injectable, Optional, Inject } from '@nestjs/common';

// Parity: @Optional dependency is absent → Nest injects undefined, plugin stays
// silent.
export const OPT = 'OPT';
@Injectable()
export class Consumer {
	constructor(@Optional() @Inject(OPT) private x?: unknown) {}
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
