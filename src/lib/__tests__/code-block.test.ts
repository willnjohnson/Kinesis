import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { extractCodeText, normalizeCopiedCode } from '../code-highlight';

describe('MarkdownCodeBlock text extraction', () => {
    it('extracts plain text from nested highlighted spans', () => {
        const tree = createElement(
            'code',
            { className: 'language-ts' },
            createElement('span', { className: 'hljs-keyword' }, 'const'),
            ' x = ',
            createElement('span', { className: 'hljs-number' }, '42'),
            ';\n',
        );
        expect(extractCodeText(tree)).toBe('const x = 42;\n');
    });

    it('ignores booleans and nullish children', () => {
        expect(extractCodeText([null, false, 'echo hi', undefined, true])).toBe('echo hi');
    });

    it('strips a single trailing newline without removing internal newlines', () => {
        expect(normalizeCopiedCode('line 1\nline 2\n')).toBe('line 1\nline 2');
        expect(normalizeCopiedCode('line 1\n\n')).toBe('line 1\n');
        expect(normalizeCopiedCode('single line')).toBe('single line');
    });
});
