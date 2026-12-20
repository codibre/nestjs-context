import { convertModule } from '../../src/contract';
import type { DynModule } from '../../src/dyn-module';

/** Reads the export surface a converted module type carries. */
type ExportsOf<M> = M extends DynModule<infer E> ? E : never;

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

		expect(convertModule<[ClassModule]>(ClassModule)).toBe(ClassModule);
		expect(convertModule<[ClassModule]>(dynamic)).toBe(dynamic);
		expect(convertModule<[ClassModule]>(forward)).toBe(forward);
		expect(convertModule<[ClassModule]>(pending)).toBe(pending);
	});

	test('maps exactly the listed symbols onto the DynModule surface', () => {
		class MailerService {}
		class ThirdPartyMailer {}
		const converted = convertModule<[MailerService]>(ThirdPartyMailer);
		// compile-time: the surface is exactly MailerService…
		const svc: ExportsOf<typeof converted> = MailerService;
		expect(svc).toBe(MailerService);
		// …runtime: the very same value, untouched.
		expect(converted).toBe(ThirdPartyMailer);
	});

	test('rejects values that are not NestJS modules', () => {
		class MailerService {}
		// @ts-expect-error — a number is not a module (class | DynamicModule | Promise | ForwardReference)
		const bad = convertModule<[MailerService]>(42);
		// @ts-expect-error — a plain string is not a module either
		const badStr = convertModule<[MailerService]>('nope');
		expect(bad).toBe(42);
		expect(badStr).toBe('nope');
	});
});
