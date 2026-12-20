import { Module } from '@nestjs/common';
import { MidModule } from './mid.module';

// Helper: re-exports MidModule (which re-exports OriginModule) — a chain.
@Module({ imports: [MidModule], exports: [MidModule] })
export class TopModule {}
