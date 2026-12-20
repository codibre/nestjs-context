import { Module, Injectable, Optional } from '@nestjs/common';

// Parity: @Optional() on a CLASS dependency that is absent → Nest injects
// undefined (no error), plugin stays silent.
@Injectable()
export class Dep {}
@Injectable()
export class Consumer {
	constructor(@Optional() private dep?: Dep) {}
}
@Module({ providers: [Consumer], exports: [] })
export class AppModule {}
