import type { Image, Link, Paragraph, PhrasingContent, Root, RootContent } from 'mdast';

/**
 * Remark plugin: a video or playlist link on a line of its own shows as a card (MarkdownLink.tsx draws it), the way a
 * pasted link unfurls in a chat app. A link inside a sentence stays a link: a card there would break the sentence.
 *
 * "A line of its own" is a line of the source, not only a paragraph: in
 *
 *     Watch these first:
 *     [Data Structures playlist](kinesis://playlist/%3ACS-DSA)
 *
 * the link has its own line, though markdown makes the two lines one paragraph. Such a paragraph is split around the
 * link: the lines before and after stay paragraphs, and the link becomes a block of its own (a div, since a card can't
 * sit inside a <p>) marked `data-embed`. The stored markdown is untouched, so exports and sync see ordinary links.
 *
 * Run it before remarkSourceLines (lib/preview-sync.ts): the blocks it makes carry the positions of their lines, so the
 * editor and preview still line up.
 */

const EMBEDDABLE = /^kinesis:\/\/(video|playlist)\//;

const isEmbeddable = (node: PhrasingContent): node is Link => node.type === 'link' && EMBEDDABLE.test(node.url);
const isBlank = (node: PhrasingContent) => node.type === 'text' && node.value.trim() === '';

interface Line {
    nodes: PhrasingContent[];
    /** What separated it from the line before: a soft line break ('\n' in the text) or a hard one. */
    sep: 'soft' | 'hard' | null;
}

function spanOf(nodes: PhrasingContent[]): Paragraph['position'] {
    const first = nodes.find(n => n.position)?.position;
    const last = [...nodes].reverse().find(n => n.position)?.position;
    return first && last ? { start: first.start, end: last.end } : undefined;
}

function splitParagraph(paragraph: Paragraph): RootContent[] {
    const lines: Line[] = [{ nodes: [], sep: null }];
    for (const child of paragraph.children) {
        if (child.type === 'text' && child.value.includes('\n')) {
            child.value.split('\n').forEach((part, i) => {
                if (i > 0) lines.push({ nodes: [], sep: 'soft' });
                if (part) lines[lines.length - 1].nodes.push({ ...child, value: part });
            });
        } else if (child.type === 'break') {
            lines.push({ nodes: [], sep: 'hard' });
        } else {
            lines[lines.length - 1].nodes.push(child);
        }
    }
    const embedIn = (line: Line): Link | null => {
        const meaningful = line.nodes.filter(n => !isBlank(n));
        return meaningful.length === 1 && isEmbeddable(meaningful[0]) ? meaningful[0] : null;
    };
    if (!lines.some(embedIn)) return [paragraph];

    const out: RootContent[] = [];
    let pending: Line[] = [];
    const flush = () => {
        const children: PhrasingContent[] = [];
        pending.forEach((line, i) => {
            if (i > 0) children.push(line.sep === 'hard' ? { type: 'break' } : { type: 'text', value: '\n' });
            children.push(...line.nodes);
        });
        if (children.some(n => !isBlank(n) && n.type !== 'break')) {
            out.push({ type: 'paragraph', children, position: spanOf(children) });
        }
        pending = [];
    };
    for (const line of lines) {
        const link = embedIn(line);
        if (!link) {
            pending.push(line);
            continue;
        }
        flush();
        const marked: Link = { ...link, data: { ...link.data, hProperties: { ...link.data?.hProperties, dataEmbed: 'true' } } };
        out.push({ type: 'paragraph', children: [marked], position: link.position, data: { hName: 'div', hProperties: { className: ['k-embed'] } } });
    }
    flush();
    return out;
}

/** Marks the creator's link in a summary's "Channel Info: [Name](kinesis://bio/handle)" footer (db/summaries.rs writes
 *  it) as `data-channel-info`, so MarkdownLink.tsx can put the channel's alias badge before it. Done here, rather than
 *  as a plugin of its own, because every markdown view already runs this one. */
function markChannelInfo(paragraph: Paragraph) {
    paragraph.children.forEach((node, i) => {
        if (node.type !== 'link' || !node.url.startsWith('kinesis://bio/')) return;
        const before = paragraph.children[i - 1];
        if (before?.type !== 'text' || !/(^|\n)\s*Channel Info:\s*$/.test(before.value)) return;
        node.data = { ...node.data, hProperties: { ...node.data?.hProperties, dataChannelInfo: 'true' } };
    });
}

const IS_LOCAL_OR_MEDIA = /^(?:file:\/\/\/?|[A-Za-z]:[\\/]|\\\\|\/(?!\/)|https?:\/\/)/i;
const MEDIA_EXTENSIONS = /\.(pdf|png|jpe?g|gif|webp|bmp|svg|ico|avif|tiff?)($|[?#])/i;

function phrasingToText(node: RootContent | PhrasingContent): string {
    if ('value' in node && typeof (node as { value?: unknown }).value === 'string') {
        const val = (node as { value: string }).value;
        if (node.type === 'inlineCode') return '`' + val + '`';
        return val;
    }
    if ('children' in node && Array.isArray((node as { children?: unknown[] }).children)) {
        const inner = (node as { children: PhrasingContent[] }).children.map(phrasingToText).join('');
        if (node.type === 'emphasis') return '_' + inner + '_';
        if (node.type === 'strong') return '**' + inner + '**';
        if (node.type === 'delete') return '~~' + inner + '~~';
        return inner;
    }
    return '';
}

/** CommonMark does not parse destinations with spaces inside `(...)` unless wrapped in `<...>`.
 *  This recovers local file paths and media links with spaces from plain text and phrasing nodes,
 *  including cases where underscores or hyphens in filenames were parsed as formatting, creating
 *  proper image and link nodes with support for balanced parentheses. */
export function transformLocalMedia(parent: Root | RootContent) {
    if (!('children' in parent) || !Array.isArray(parent.children)) return;
    const children = (parent as { children: RootContent[] }).children;
    const next: RootContent[] = [];

    let idx = 0;
    while (idx < children.length) {
        const child = children[idx];
        if (child.type === 'text' && child.value && (child.value.includes('](') || /(!?)\[[^\]]*\]\(/.test(child.value))) {
            let str = child.value;
            let endIdx = idx;

            // Check if there's an opener whose destination does not close in child.value
            const openerRegex = /(!?)\[([^\]]*)\]\(/g;
            let needsLookahead = false;
            while (openerRegex.exec(str) !== null) {
                let d = 1;
                let j = openerRegex.lastIndex;
                while (j < str.length && d > 0) {
                    if (str[j] === '(') d++;
                    else if (str[j] === ')') d--;
                    else if (str[j] === '\n' || str[j] === '\r') break;
                    j++;
                }
                if (d > 0) {
                    needsLookahead = true;
                    break;
                }
            }

            if (needsLookahead) {
                // Stitch subsequent phrasing nodes until balanced or no more phrasing nodes
                for (let k = idx + 1; k < children.length; k++) {
                    const sibling = children[k];
                    if (['text', 'emphasis', 'strong', 'delete', 'inlineCode'].includes(sibling.type)) {
                        const sText = phrasingToText(sibling);
                        str += sText;
                        endIdx = k;
                        // check if balanced
                        let d = 1;
                        let startPos = str.indexOf('](') + 2;
                        let j = startPos;
                        while (j < str.length && d > 0) {
                            if (str[j] === '(') d++;
                            else if (str[j] === ')') d--;
                            else if (str[j] === '\n' || str[j] === '\r') break;
                            j++;
                        }
                        if (d === 0) break;
                    } else {
                        break;
                    }
                }
            }

            // Now parse str for links/images
            openerRegex.lastIndex = 0;
            let match: RegExpExecArray | null;
            let lastIndex = 0;
            let foundAny = false;

            while ((match = openerRegex.exec(str)) !== null) {
                const isImg = match[1] === '!';
                const label = match[2];
                const destStart = openerRegex.lastIndex;

                let depth = 1;
                let i = destStart;
                while (i < str.length && depth > 0) {
                    if (str[i] === '(') depth++;
                    else if (str[i] === ')') depth--;
                    else if (str[i] === '\n' || str[i] === '\r') break;
                    i++;
                }

                if (depth === 0) {
                    let dest = str.slice(destStart, i - 1).trim();
                    if (dest.startsWith('<') && dest.endsWith('>')) {
                        dest = dest.slice(1, -1).trim();
                    }
                    if (IS_LOCAL_OR_MEDIA.test(dest) || MEDIA_EXTENSIONS.test(dest)) {
                        foundAny = true;
                        const matchStart = match.index;
                        if (matchStart > lastIndex) {
                            next.push({ type: 'text', value: str.slice(lastIndex, matchStart) } as RootContent);
                        }
                        if (isImg) {
                            next.push({ type: 'image', alt: label, url: dest, title: null } as Image as RootContent);
                        } else {
                            next.push({ type: 'link', url: dest, title: null, children: [{ type: 'text', value: label }] } as Link as RootContent);
                        }
                        lastIndex = i;
                        openerRegex.lastIndex = i;
                    }
                }
            }

            if (foundAny) {
                if (lastIndex < str.length) {
                    next.push({ type: 'text', value: str.slice(lastIndex) } as RootContent);
                }
                idx = endIdx + 1;
                continue;
            } else {
                next.push(child);
                idx++;
                continue;
            }
        } else {
            if ('children' in child && Array.isArray((child as Root | RootContent).children)) {
                transformLocalMedia(child as RootContent);
            }
            next.push(child);
            idx++;
        }
    }
    (parent as { children: RootContent[] }).children = next;
}

function transform(parent: Root | RootContent) {
    if (!('children' in parent)) return;
    const next: RootContent[] = [];
    for (const child of parent.children as RootContent[]) {
        if (child.type === 'paragraph') markChannelInfo(child);
        if (child.type === 'paragraph') next.push(...splitParagraph(child));
        else {
            transform(child);
            next.push(child);
        }
    }
    (parent as { children: RootContent[] }).children = next;
}

export function remarkEmbeds() {
    return (tree: Root) => {
        transformLocalMedia(tree);
        transform(tree);
    };
}
