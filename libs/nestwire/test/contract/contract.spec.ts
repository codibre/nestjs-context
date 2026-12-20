import { convertModule } from '../../src/contract';

describe('convertModule', () => {
	test('accepts every module shape NestJS allows, identity at runtime', () => {
		// class form
		class ClassModule {}
		// dynamic-module form
		const dynamic = { module: ClassModule };
		// forward-reference form
		const forward = { forwardRef: () => ClassModule };
		// async (promise) form
		const pending = Promise.resolve({ module: ClassModule });

		expect(convertModule(ClassModule)).toBe(ClassModule);
		expect(convertModule(dynamic)).toBe(dynamic);
		expect(convertModule(forward)).toBe(forward);
		expect(convertModule(pending)).toBe(pending);
	});

	test('re-types the module as the declared contract without changing it', () => {
		interface MailerContract {
			readonly sends: boolean;
		}
		class ThirdPartyMailer {}
		// compile-time: the result is typed as MailerContract…
		const asContract: MailerContract =
			convertModule<MailerContract>(ThirdPartyMailer);
		// …runtime: the very same value, untouched.
		expect(asContract).toBe(ThirdPartyMailer);
	});

	test('rejects values that are not NestJS modules', () => {
		// @ts-expect-error — a number is not a module (class | DynamicModule | Promise | ForwardReference)
		const bad = convertModule<number>(42);
		// @ts-expect-error — a plain string is not a module either
		const badStr = convertModule<string>('nope');
		expect(bad).toBe(42);
		expect(badStr).toBe('nope');
	});
});
