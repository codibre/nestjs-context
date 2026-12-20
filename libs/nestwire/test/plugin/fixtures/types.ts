export interface AppConfig {
	url: string;
}

export interface RetryOptions {
	retries: number;
}

export abstract class DbClient {}

export class Clock {}

export class Logger {}
