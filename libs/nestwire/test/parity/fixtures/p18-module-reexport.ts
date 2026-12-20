import { Module, Injectable } from '@nestjs/common';
import { Dep } from './_helpers/origin.module';
import { MidModule } from './_helpers/mid.module';

// Parity: module re-export. MidModule re-exports OriginModule (via
// `exports: [OriginModule]`), which exports Dep. Nest resolves Dep through the
// re-export; the plugin follows the same chain.
@Injectable()
export class Consumer {
	constructor(private dep: Dep) {}
}
@Module({ imports: [MidModule], providers: [Consumer], exports: [] })
export class AppModule {}
