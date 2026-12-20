import { Module } from '@nestjs/common';
import { OriginModule } from './origin.module';

// Helper: re-exports OriginModule by listing it in `exports` — Nest's real
// re-export mechanism (import the module, then put it in exports).
@Module({ imports: [OriginModule], exports: [OriginModule] })
export class MidModule {}
