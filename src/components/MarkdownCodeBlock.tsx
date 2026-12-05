import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import { Check, Clipboard } from 'lucide-react';
import { extractCodeText, normalizeCopiedCode } from '../lib/code-highlight';

/**
 * Shared `<pre>` renderer for Markdown views (pass as `components={{ pre: MarkdownCodeBlock }}`).
 * Adds a top-right clipboard button outside `<pre>` so copying works cleanly even when horizontal
 * scrolling is active and never pollutes "Copy as Markdown" (`data-md-skip`).
 */
export function MarkdownCodeBlock({
    className,
    children,
    ...rest
}: ComponentPropsWithoutRef<'pre'> & { node?: unknown }) {
    const preRef = useRef<HTMLPreElement>(null);
    const timerRef = useRef<number | null>(null);
    const [copied, setCopied] = useState(false);

    // Strip react-markdown's `node` HAST prop so it is not forwarded onto the DOM `<pre>`.
    const { node, ...props } = rest;
    void node;

    useEffect(() => () => {
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    }, []);

    const handleCopy = (e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        const domText = (preRef.current?.querySelector('code') ?? preRef.current)?.textContent;
        const code = normalizeCopiedCode(domText ?? extractCodeText(children));
        navigator.clipboard?.writeText(code).then(() => {
            setCopied(true);
            if (timerRef.current !== null) window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => {
                setCopied(false);
                timerRef.current = null;
            }, 1500);
        }).catch(() => {});
    };

    return (
        <div className="relative group/code my-3 first:mt-0 last:mb-0">
            <pre
                ref={preRef}
                {...props}
                className={`${className ?? ''} !my-0 pr-10`}
            >
                {children}
            </pre>
            <button
                type="button"
                data-md-skip=""
                onClick={handleCopy}
                title={copied ? 'Copied' : 'Copy code'}
                aria-label={copied ? 'Copied' : 'Copy code'}
                className={`absolute top-2 right-2 z-10 p-1 rounded select-none cursor-pointer transition-all ${
                    copied
                        ? 'opacity-100 text-[var(--k-text-white)]'
                        : 'opacity-50 group-hover/code:opacity-100 focus-visible:opacity-100 text-[var(--k-text-aaaaaa)] hover:text-[var(--k-text-white)]'
                }`}
            >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Clipboard className="w-3.5 h-3.5" />}
            </button>
        </div>
    );
}
