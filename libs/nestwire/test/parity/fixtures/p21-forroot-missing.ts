import { Module, Injectable } from '@nestjs/common';
import { dynModule } from '../../../src/dyn-module';

// Parity: forRoot that does NOT export what the consumer injects. Nest fails
// ("can't resolve dependencies"); the plugin reports the same missing symbol.
@Injectable()
export class FooService {}

export class FooModule {
	static forRoot() {
		return dynModule({
			module: FooModule,
			providers: [FooService],
			exports: [FooService],
		});
	}
}

@Injectable()
export class UnrelatedService {}

@Injectable()
export class BarService {
	constructor(private readonly dep: UnrelatedService) {}
}

@Module({
	imports: [FooModule.forRoot()],
	providers: [BarService],
	exports: [],
})
export class AppModule {}
