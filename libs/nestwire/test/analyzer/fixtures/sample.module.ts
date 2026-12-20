import { Module } from '@nestjs/common';

// Fixture for the analyzer cross-version test. The analyzer is syntactic +
// type-aware: it reads the `@Module` decorator and classifies each provider
// constructor parameter via the type checker. Interface-typed params must be
// auto-ignored; class-typed params must be flagged as injectable.

interface AppConfig {
	url: string;
}
interface RetryOptions {
	retries: number;
}
abstract class DbClient {}
class Clock {}

class Repo {
	constructor(
		private db: DbClient,
		private cfg: AppConfig,
		private clock: Clock,
		private retries: RetryOptions,
	) {}
}

@Module({ providers: [Repo] })
export class SampleModule {}
