import { Module, Injectable } from '@nestjs/common';
import { Dep } from './_helpers/origin.module';
import { TopModule } from './_helpers/top.module';

// Parity: re-export CHAIN. TopModule re-exports MidModule, which re-exports
// OriginModule, which exports Dep. Both Nest and the plugin resolve Dep through
// the whole chain.
@Injectable()
export class Consumer {
	constructor(private dep: Dep) {}
}
@Module({ imports: [TopModule], providers: [Consumer], exports: [] })
export class AppModule {}
