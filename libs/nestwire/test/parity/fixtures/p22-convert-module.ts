import { Module, Injectable } from '@nestjs/common';
import { convertModule } from '../../../src/contract';

// Parity: convertModule adapting an "ecosystem" module. ThirdPartyMailer
// (in reality: compiled, opaque) is re-typed as exporting MailerService. The
// plugin reads that surface off the convertModule result's type.
@Injectable()
export class MailerService {}

class ThirdPartyMailerHost {}
const ThirdPartyMailer = {
	module: ThirdPartyMailerHost,
	providers: [MailerService],
	exports: [MailerService],
};

const MailerModule = convertModule<[MailerService]>(ThirdPartyMailer);

@Injectable()
export class AppService {
	constructor(private readonly mailer: MailerService) {}
}

@Module({
	imports: [MailerModule],
	providers: [AppService],
	exports: [],
})
export class AppModule {}
