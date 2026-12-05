import { isValidElement, type ReactNode } from 'react';
import rehypeHighlight from 'rehype-highlight';
import type { Options } from 'react-markdown';

/** Extracts plain text from React children (handles highlight.js `<span>` trees as a fallback). */
export function extractCodeText(node: ReactNode): string {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(extractCodeText).join('');
    if (isValidElement<{ children?: ReactNode }>(node)) return extractCodeText(node.props.children);
    return '';
}

/** Strips the single trailing newline that CommonMark fenced code blocks emit inside `<code>`. */
export function normalizeCopiedCode(raw: string): string {
    return raw.replace(/\n$/, '');
}

/**
 * Colors the code in a fenced block that names its language:
 *
 *     ```cpp
 *     int main() { return 0; }
 *     ```
 *
 * Pass as `rehypePlugins={CODE_HIGHLIGHT}` to a Markdown view. It marks each keyword, string, comment and so on with a
 * class (highlight.js's `hljs-*`); index.css gives those the active theme's code colors (lib/themes.ts's `syntax`), so a
 * block reads as its theme does in an editor. The languages are highlight.js's common set (about three dozen: C, C++,
 * C#, Python, JavaScript, TypeScript, Java, Go, Rust, Kotlin, Swift, PHP, Ruby, SQL, Bash, JSON, YAML, HTML/XML, CSS,
 * Markdown, diff and more). A block that names none, or one this doesn't know, is left as plain text: guessing a
 * language from a few lines colors prose as code.
 */
export const CODE_HIGHLIGHT: NonNullable<Options['rehypePlugins']> = [[rehypeHighlight, { detect: false }]];
