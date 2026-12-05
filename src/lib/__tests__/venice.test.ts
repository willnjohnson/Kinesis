import { describe, expect, it } from 'vitest';
import { validateVeniceMaxTokens } from '../venice';

describe('validateVeniceMaxTokens', () => {
    it('treats blank input as using the model default', () => {
        expect(validateVeniceMaxTokens('')).toEqual({ value: '', parsed: null, error: null });
        expect(validateVeniceMaxTokens('   ')).toEqual({ value: '', parsed: null, error: null });
    });

    it('accepts positive whole numbers and normalizes whitespace/leading zeros', () => {
        expect(validateVeniceMaxTokens('131072')).toEqual({ value: '131072', parsed: 131072, error: null });
        expect(validateVeniceMaxTokens(' 65536 ')).toEqual({ value: '65536', parsed: 65536, error: null });
        expect(validateVeniceMaxTokens('001024')).toEqual({ value: '1024', parsed: 1024, error: null });
        expect(validateVeniceMaxTokens('1')).toEqual({ value: '1', parsed: 1, error: null });
    });

    it('rejects zero, negative, fractional, non-numeric, and unsafe-integer values', () => {
        for (const bad of ['0', '000', '-1', '-131072', '12.5', '1e5', '131,072', '131k', 'abc', '99999999999999999999']) {
            const res = validateVeniceMaxTokens(bad);
            expect(res.value).toBeNull();
            expect(res.parsed).toBeNull();
            expect(res.error).toBeTruthy();
        }
    });
});

