import { Module, Injectable } from '@nestjs/common';

// Parity: `useExisting` across imported modules (#29). ProviderModule EXPORTS
// AppLogger; AppModule imports it and aliases it via `useExisting`, and a
// consumer injects the aliased class. Nest resolves AppLogger through the
// imported module's export surface — the engine follows the same chain and
// stays silent (the reporter's plain cross-module case already works; this
// fixture pins it against the real Nest bootstrap so it cannot regress).
@Injectable()
export class AppLogger {}

@Module({ providers: [AppLogger], exports: [AppLogger] })
export class ProviderModule {}

@Injectable()
export class Consumer {
	constructor(private logger: AppLogger) {}
}

@Module({
	imports: [ProviderModule],
	providers: [Consumer, { provide: 'LOGGER', useExisting: AppLogger }],
	exports: [],
})
export class AppModule {}
