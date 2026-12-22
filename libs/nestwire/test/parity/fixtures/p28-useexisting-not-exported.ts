import { Module, Injectable } from '@nestjs/common';

// Parity: `useExisting` to a token the imported module PROVIDES but does not
// EXPORT (#29). Nest cannot resolve AppLogger in AppModule's context — the
// imported module's non-exported providers are invisible to importers — so
// bootstrap fails, and the engine must report it too: same verdict, not a
// false positive. This is the shape behind the "AppLogger required by
// useExisting" reports: correct parity, fixed by exporting the token (or by
// the global-registration API proposed in #29 when the module is not ours).
@Injectable()
export class AppLogger {}

@Module({ providers: [AppLogger] })
export class ProviderModule {}

@Module({
	imports: [ProviderModule],
	providers: [{ provide: 'LOGGER', useExisting: AppLogger }],
	exports: [],
})
export class AppModule {}
