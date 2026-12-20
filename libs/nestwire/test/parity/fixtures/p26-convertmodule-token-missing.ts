import { Module, Injectable, Inject } from '@nestjs/common';
import { convertModule } from '../../../src/contract';

// Parity: the consumer injects a TOKEN that the convertModule'd module neither
// provides nor declares in its export surface. The contract is accurate — it
// declares exactly what the module exports (MailerService) — so Nest fails at
// bootstrap AND the plugin reports the same token. Both fail, same symbol.
export const CACHE = 'CACHE';

@Injectable()
class MailerService {}

class ThirdPartyMailerHost {}
const ThirdPartyMailer = {
	module: ThirdPartyMailerHost,
	providers: [MailerService],
	exports: [MailerService],
};

const MailerModule = convertModule<[MailerService]>(ThirdPartyMailer);

@Injectable()
class ReportService {
	constructor(@Inject(CACHE) private readonly cache: unknown) {}
}

@Module({
	imports: [MailerModule],
	providers: [ReportService],
	exports: [],
})
export class AppModule {}
