import type { KeyboardEvent, MouseEvent } from 'react';
import { requestLinkPicker } from './internal-links';
import { stripMarkdownFormatting } from './markdown-format';
import {
    blockInsertion, enterOnList, indentTarget, listBlock, nestedItemUnder, outdentTarget, parseListItem, parseTask, QA_QUESTION, QA_TEMPLATE,
    qaFromSelection, renumberOrdered, shiftLines, TABLE_FIRST_CELL, TABLE_TEMPLATE, tableFromTabs, toggleDone, toggleTaskLines,
} from './markdown-lists';

/**
 * Formatting for plain-textarea markdown editors, shared by every markdown textarea in the app
 * (Sidebar's transcript/summary editors, glossary term definitions, biography bio text). The same
 * actions are reachable from keyboard shortcuts (handleMarkdownKeyDown) and from the right-click
 * menu that appears over selected text (handleMarkdownContextMenu, drawn by
 * components/MarkdownContextMenu.tsx).
 */

export type MarkdownAction =
    | 'bold' | 'italic' | 'strikethrough' | 'highlight' | 'code' | 'link' | 'image' | 'localImage' | 'localPdf'
    | 'linkToApp' | 'blockquote' | 'blockquoteSingle' | 'blockquoteMulti' | 'bulletList' | 'numberedList' | 'taskList' | 'table' | 'horizontalRule'
    | 'clearFormatting' | 'questionAnswer' | 'linkFlashcards' | 'makeTerm'
    | 'calloutNote' | 'calloutTip' | 'calloutImportant' | 'calloutWarning' | 'calloutCaution'
    | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

// Resolved once at startup from Tauri's path API; falls back to '<user>' in
// non-Tauri environments (tests, Storybook, etc.).
let _cachedHome: string | null = null;
(async () => {
    try {
        const { homeDir } = await import('@tauri-apps/api/path');
        const home = await homeDir();
        // Normalise backslashes so the placeholder path is always forward-slash.
        _cachedHome = home.replace(/\\/g, '/').replace(/\/$/, '');
    } catch {
        // Not running inside Tauri — keep _cachedHome as null.
    }
})();

export function localMediaPaths(): { pdf: string; image: string } {
    const isWindows = typeof navigator !== 'undefined' && (/Win/i.test(navigator.platform) || /Windows/i.test(navigator.userAgent));
    const isMac = typeof navigator !== 'undefined' && (/Mac/i.test(navigator.platform) || /Macintosh/i.test(navigator.userAgent));

    if (_cachedHome) {
        // Use the actual resolved home directory.
        const docs = `${_cachedHome}/Documents`;
        return { pdf: `${docs}/example.pdf`, image: `${docs}/example.png` };
    }

    // Tauri hasn't resolved yet (or isn't available) — use a typed placeholder.
    const user = '<user>';
    if (isWindows) {
        return { pdf: `C:/Users/${user}/Documents/example.pdf`, image: `C:/Users/${user}/Documents/example.png` };
    }
    if (isMac) {
        return { pdf: `/Users/${user}/Documents/example.pdf`, image: `/Users/${user}/Documents/example.png` };
    }
    return { pdf: `/home/${user}/Documents/example.pdf`, image: `/home/${user}/Documents/example.png` };
}


const patterns: Record<string, { prefix: string; suffix: string; detect?: RegExp; defaultText?: string }> = {
    bold: { prefix: '**', suffix: '**', detect: /^\*\*(.*)\*\*$/s },
    italic: { prefix: '*', suffix: '*', detect: /^\*(.*)\*$/s },
    strikethrough: { prefix: '~~', suffix: '~~', detect: /^~~(.*)~~$/s },
    highlight: { prefix: '==', suffix: '==', detect: /^==(.*)==$/s },
    code: { prefix: '`', suffix: '`', detect: /^`(.*)`$/s },
    link: { prefix: '[', suffix: '](https://example.com)', defaultText: 'URL Title' },
    image: { prefix: '![', suffix: '](https://i.imgur.com/7Cn5qJG.png)', defaultText: 'Image' },
};

/** Wraps the selection, or unwraps it when it is already wrapped. With nothing selected, a link or image
 *  is inserted with its template text selected (to type over); bold, italic and the rest are inserted
 *  as an empty pair with the caret between, ready to type. */
function wrapSelection(target: HTMLTextAreaElement, type: string) {
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const selectedText = target.value.substring(start, end);
    const media = localMediaPaths();
    const pattern = type === 'localImage'
        ? { prefix: '![', suffix: `](${media.image})`, defaultText: 'Image Title' }
        : type === 'localPdf'
        ? { prefix: '![', suffix: `](${media.pdf})`, defaultText: 'PDF Title' }
        : patterns[type];
    if (!pattern) return;
    const { prefix, suffix, detect, defaultText } = pattern;
    const isLink = type === 'link' || type === 'image' || type === 'localImage' || type === 'localPdf';

    let replacement: string;
    let newSelectionStart: number;
    let newSelectionEnd: number;

    // Code over more than one line is a fenced block (``` on a line of its own above and below), not a pair of single
    // backticks, which only mark code within a line. A fenced block selected whole is taken out of its fence.
    const fenced = type === 'code' ? /^(`{3,})[^\n]*\n([\s\S]*)\n\1$/.exec(selectedText) : null;
    // Whole lines selected with the line break after them: the break stays after the block, not inside it.
    const trailingBreak = selectedText.endsWith('\n');
    const lines = trailingBreak ? selectedText.slice(0, -1) : selectedText;

    const unwrapped = selectedText && detect ? selectedText.match(detect) : null;
    if (fenced) {
        replacement = fenced[2];
        newSelectionStart = start;
        newSelectionEnd = start + replacement.length;
    } else if (type === 'code' && lines.includes('\n') && !unwrapped) {
        // A longer fence when the text has ``` of its own. The fence gets lines of its own: a break is added before it
        // where the selection starts partway through a line, and after it where it ends partway through one.
        const fence = lines.includes('```') ? '````' : '```';
        const before = start > 0 && target.value[start - 1] !== '\n' ? '\n' : '';
        const after = trailingBreak ? '\n' : end < target.value.length && target.value[end] !== '\n' ? '\n' : '';
        const block = `${fence}\n${lines}\n${fence}`;
        replacement = before + block + after;
        // The block itself selected, so the same button takes the fence off again.
        newSelectionStart = start + before.length;
        newSelectionEnd = newSelectionStart + block.length;
    } else if (unwrapped) {
        // Unwrap: remove markdown
        replacement = unwrapped[1];
        newSelectionStart = start;
        newSelectionEnd = start + replacement.length;
    } else if (selectedText) {
        replacement = prefix + selectedText + suffix;
        if (isLink) {
            // The address is the template part: select it to type over. ("](" is 2 characters, ")" is 1.)
            newSelectionStart = start + prefix.length + selectedText.length + 2;
            newSelectionEnd = newSelectionStart + suffix.length - 3;
        } else {
            // Select the whole result, so the same shortcut takes the formatting off again.
            newSelectionStart = start;
            newSelectionEnd = start + replacement.length;
        }
    } else if (defaultText) {
        // Template text (a link's title, an image's alt text) is selected so typing replaces it.
        replacement = prefix + defaultText + suffix;
        newSelectionStart = start + prefix.length;
        newSelectionEnd = newSelectionStart + defaultText.length;
    } else {
        // An empty pair, with the caret between.
        replacement = prefix + suffix;
        newSelectionStart = newSelectionEnd = start + prefix.length;
    }

    // Preserve scroll position of nearest scrollable ancestor before focus/selection changes
    const scrollable = (target as HTMLElement).closest('.overflow-y-auto') as HTMLElement | null;
    const scrollTop = scrollable?.scrollTop ?? 0;
    target.focus();
    document.execCommand('insertText', false, replacement);
    setTimeout(() => {
        target.setSelectionRange(newSelectionStart, newSelectionEnd);
        if (scrollable) {
            scrollable.scrollTop = scrollTop;
            requestAnimationFrame(() => { scrollable.scrollTop = scrollTop; });
        }
    }, 0);
}

/** Puts a prefix on every line the selection touches (optionally stripping an existing one first). */
function prependLines(target: HTMLTextAreaElement, getPrefix: (index: number) => string, stripPattern?: RegExp) {
    const value = target.value;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const beforeSelection = value.substring(0, start);
    const lineStart = beforeSelection.lastIndexOf('\n') + 1;
    const afterSelection = value.substring(end);
    const lineEndOffset = afterSelection.indexOf('\n');
    const lineEnd = lineEndOffset === -1 ? value.length : end + lineEndOffset;

    const linesToModify = value.substring(lineStart, lineEnd).split('\n');
    const modifiedLines = linesToModify.map((line, i) => {
        const prefix = getPrefix(i);
        if (stripPattern) {
            const stripped = line.replace(stripPattern, '');
            return prefix + stripped;
        }
        return prefix + line;
    });
    const modifiedText = modifiedLines.join('\n');

    // Replace the full line range with modified text
    const scrollable = (target as HTMLElement).closest('.overflow-y-auto') as HTMLElement | null;
    const scrollTop = scrollable?.scrollTop ?? 0;
    target.focus();
    target.setSelectionRange(lineStart, lineEnd);
    document.execCommand('insertText', false, modifiedText);
    setTimeout(() => {
        if (start === end) {
            // Nothing was selected: the caret goes after what was added (typically right after a
            // ">" or "- " on a new line), not over the line.
            const caret = Math.max(lineStart, start + modifiedText.length - (lineEnd - lineStart));
            target.setSelectionRange(caret, caret);
        } else {
            target.setSelectionRange(lineStart, lineStart + modifiedText.length);
        }
        if (scrollable) {
            scrollable.scrollTop = scrollTop;
        }
    }, 0);
}

// ── Task lists, tables and rules ─────────────────────────────────────────────

/** Start and end (before the line break) of the line containing `pos`. */
function lineBounds(value: string, pos: number): { start: number; end: number } {
    const start = value.lastIndexOf('\n', pos - 1) + 1;
    const end = value.indexOf('\n', pos);
    return { start, end: end === -1 ? value.length : end };
}

/** For a caret on a blank line between two texts: the newlines to add so a block placed there has a blank line
 *  above and below it. `null` when it isn't that case (a selection, a line with text, or nothing after it). */
function blankLinePadding(value: string, start: number, end: number): { before: string; after: string } | null {
    if (start !== end) return null;
    const { start: lineStartPos, end: lineEndPos } = lineBounds(value, start);
    if (value.substring(lineStartPos, lineEndPos).trim() !== '') return null;
    const above = value.substring(0, lineStartPos);
    const below = value.substring(lineEndPos);
    if (below.trim() === '') return null;

    let trailing = 0;
    while (trailing < above.length && above[above.length - 1 - trailing] === '\n') trailing++;
    let leading = 0;
    while (leading < below.length && below[leading] === '\n') leading++;

    // Above: the previous line must be followed by one empty line. Below: this line's own break plus one empty line.
    const before = above.trim() === '' ? 0 : Math.max(0, 2 - trailing);
    const after = Math.max(0, 2 - leading);
    return { before: '\n'.repeat(before), after: '\n'.repeat(after) };
}

/** Puts the padding around the caret and leaves the caret on the line between, where the block goes.
 *  Synchronous, so a following wrapSelection / link picker sees the new position. */
function padAtCaret(target: HTMLTextAreaElement, pad: { before: string; after: string }): number {
    const at = target.selectionStart + pad.before.length;
    const text = pad.before + pad.after;
    if (text) {
        target.focus();
        document.execCommand('insertText', false, text);
        target.setSelectionRange(at, at);
    }
    return at;
}

/** Replaces text[from, to) with `text` the way typing would (keeping undo history), then puts the
 *  caret at `caret` when given. */
function replaceRange(target: HTMLTextAreaElement, from: number, to: number, text: string, caret?: number) {
    const scrollable = (target as HTMLElement).closest('.overflow-y-auto') as HTMLElement | null;
    const scrollTop = scrollable?.scrollTop ?? 0;
    target.focus();
    target.setSelectionRange(from, to);
    document.execCommand('insertText', false, text);
    setTimeout(() => {
        if (caret !== undefined) target.setSelectionRange(caret, caret);
        if (scrollable) {
            scrollable.scrollTop = scrollTop;
        }
    }, 0);
}

/** Ctrl+T: turns the selected lines into a task list, or back into plain lines. */
function toggleTaskList(target: HTMLTextAreaElement) {
    const value = target.value;
    const { start: selStart, end: selEnd } = { start: target.selectionStart, end: target.selectionEnd };
    const from = lineBounds(value, selStart).start;
    const to = lineBounds(value, selEnd).end;
    const oldLines = value.substring(from, to).split('\n');
    const newLines = toggleTaskLines(oldLines);
    const text = newLines.join('\n');
    if (text === oldLines.join('\n')) return;
    if (selStart === selEnd) {
        // A caret stays where it was in the text: it moves by however much the line changed.
        const caret = Math.max(from, selStart + text.length - (to - from));
        replaceRange(target, from, to, text, caret);
    } else {
        replaceRange(target, from, to, text);
        setTimeout(() => target.setSelectionRange(from, from + text.length), 0);
    }
}

/** Inserts a block (table or rule) after the selected lines with a blank line on each side. */
function insertBlock(target: HTMLTextAreaElement, block: string, select?: { start: number; length: number }) {
    const value = target.value;
    const selectionStart = target.selectionStart;
    const selectionEnd = target.selectionEnd;

    let insert: string;
    let blockStartInInsert: number;

    const pad = blankLinePadding(value, selectionStart, selectionEnd);
    if (pad) {
        // Blank line between two texts: the block takes it, with a blank line kept on each side.
        insert = pad.before + block + pad.after;
        blockStartInInsert = pad.before.length;
    } else {
        const { insert: ins, blockStart: bs } = blockInsertion(value, selectionEnd, block);
        insert = ins;
        blockStartInInsert = bs;
    }

    const scrollable = (target as HTMLElement).closest('.overflow-y-auto') as HTMLElement | null;
    const scrollTop = scrollable?.scrollTop ?? 0;
    replaceRange(target, selectionStart, selectionEnd, insert);
    const at = selectionStart + blockStartInInsert;
    setTimeout(() => {
        if (select) target.setSelectionRange(at + select.start, at + select.start + select.length);
        else target.setSelectionRange(at + block.length, at + block.length);
        if (scrollable) {
            scrollable.scrollTop = scrollTop;
        }
    }, 0);
}

/** A table: selected tab-separated text (copied from a spreadsheet) becomes one, otherwise an empty
 *  two-column table is added after the line. */
function insertTable(target: HTMLTextAreaElement) {
    const start = target.selectionStart;
    const converted = tableFromTabs(target.value.substring(start, target.selectionEnd));
    if (converted) {
        const scrollable = (target as HTMLElement).closest('.overflow-y-auto') as HTMLElement | null;
        const scrollTop = scrollable?.scrollTop ?? 0;
        replaceRange(target, start, target.selectionEnd, converted);
        setTimeout(() => {
            target.setSelectionRange(start, start + converted.length);
            if (scrollable) {
                scrollable.scrollTop = scrollTop;
            }
        }, 0);
        return;
    }
    insertBlock(target, TABLE_TEMPLATE, TABLE_FIRST_CELL);
}

/** A callout (lib/remark-callouts.ts): the lines selected become a quote under its mark, `> [!NOTE]`; with nothing
 *  selected, on an empty line, an empty one is started with the caret on its first line. Lines already quoted aren't
 *  quoted twice. `fold`: one that folds, as a note can have (`> [!NOTE]-` starts folded, `> [!NOTE]+` starts open). */
export function insertCallout(target: HTMLTextAreaElement, kind: string, fold: '' | '-' | '+' = '') {
    const value = target.value;
    const from = lineBounds(value, target.selectionStart).start;
    const to = lineBounds(value, target.selectionEnd).end;
    const lines = value.substring(from, to).split('\n').map(l => (l.startsWith('>') ? l : `> ${l}`));
    const text = `> [!${kind}]${fold}\n${lines.join('\n')}`;
    replaceRange(target, from, to, text, from + text.length);
}

/** Inserts a multi-quote block: three lines with `> ` prefix, the third being `> —`. */
export function insertMultiQuote(target: HTMLTextAreaElement) {
    const value = target.value;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const hasSelection = start !== end;

    if (hasSelection) {
        // With selection, behave like regular blockquote: prefix each line with "> "
        return prependLines(target, () => '> ');
    }

    // Without selection: insert three lines "> QUOTE", "> ", "> — SOURCE"
    const from = lineBounds(value, start).start;
    const text = '> QUOTE\n> \n> — SOURCE';
    replaceRange(target, from, from, text, from + text.length);
}

/** Whether `pos` is inside maths already (a note's `$...$` or `$$...$$`, lib/note-math.ts): between a `$$` pair, or
 *  after an odd number of single dollars on its line. A dollar with a backslash before it isn't one. */
function insideMath(value: string, pos: number): boolean {
    const before = value.substring(0, pos);
    if ((before.match(/(?<!\\)\$\$/g) ?? []).length % 2 === 1) return true;
    const line = before.substring(before.lastIndexOf('\n') + 1).replace(/(?<!\\)\$\$/g, '');
    return (line.match(/(?<!\\)\$/g) ?? []).length % 2 === 1;
}

/**
 * Puts a piece of LaTeX into a note (the right-click menu's Math & Formulas). Inside a formula already, it's added as
 * it is; anywhere else it's given its dollar signs, so it's a formula of its own. `select`: the part of it to leave
 * selected, to type over (a fraction's "a"); without one the caret goes after it.
 *
 * With `wrap`, it's the formula itself that's wanted, not a piece of one: the selected text becomes a formula (in a
 * line, or on lines of its own for 'block'), or an empty one is started with the caret inside.
 */
export function insertMath(target: HTMLTextAreaElement, latex: string, { select, wrap }: { select?: string; wrap?: 'inline' | 'block' } = {}) {
    const value = target.value;
    const start = target.selectionStart, end = target.selectionEnd;
    const scrollable = (target as HTMLElement).closest('.overflow-y-auto') as HTMLElement | null;
    const scrollTop = scrollable?.scrollTop ?? 0;
    const restoreScroll = () => { if (scrollable) scrollable.scrollTop = scrollTop; };
    const bare = insideMath(value, start);
    // On a blank line between two texts the formula gets a blank line above and below (not inside maths already).
    const pad = bare ? null : blankLinePadding(value, start, end);
    const before = pad?.before ?? '';
    const after = pad?.after ?? '';

    if (wrap) {
        const inner = value.substring(start, end);
        if (wrap === 'inline') {
            replaceRange(target, start, end, `${before}$${inner}$${after}`);
            setTimeout(() => {
                target.setSelectionRange(start + before.length + 1, start + before.length + 1 + inner.length);
                restoreScroll();
            }, 0);
            return;
        }
        // On lines of its own: a break before where the line has text already, and after where more follows.
        const lead = pad ? before : (start > 0 && value[start - 1] !== '\n' ? '\n' : '');
        const tail = pad ? after : (end < value.length && value[end] !== '\n' ? '\n' : '');
        replaceRange(target, start, end, `${lead}$$\n${inner}\n$$${tail}`);
        const at = start + lead.length + 3;
        setTimeout(() => {
            target.setSelectionRange(at, at + inner.length);
            restoreScroll();
        }, 0);
        return;
    }

    const text = bare ? latex : `${before}$${latex}$${after}`;
    replaceRange(target, start, end, text);
    const offset = bare ? 0 : before.length + 1;
    const found = select ? latex.indexOf(select) : -1;
    setTimeout(() => {
        if (select && found !== -1) target.setSelectionRange(start + offset + found, start + offset + found + select.length);
        // After the piece, still inside the formula: more of it can be typed or picked.
        else target.setSelectionRange(start + offset + latex.length, start + offset + latex.length);
        restoreScroll();
    }, 0);
}

/** A question and answer (a note's "Q:" / "A:" lines): the selected text becomes one, its first line the question and
 *  the rest the answer; with nothing selected, an empty one is added after the line, the caret on its question. */
function insertQuestionAnswer(target: HTMLTextAreaElement) {
    const start = target.selectionStart;
    const made = qaFromSelection(target.value, start, target.selectionEnd);
    const scrollable = (target as HTMLElement).closest('.overflow-y-auto') as HTMLElement | null;
    const scrollTop = scrollable?.scrollTop ?? 0;
    if (made) {
        replaceRange(target, start, target.selectionEnd, made.insert, made.caret);
        if (scrollable) {
            setTimeout(() => { scrollable.scrollTop = scrollTop; }, 0);
        }
    } else {
        insertBlock(target, QA_TEMPLATE, QA_QUESTION);
        if (scrollable) {
            setTimeout(() => { scrollable.scrollTop = scrollTop; }, 0);
        }
    }
}

/** The lines above `pos`, nearest last (a bounded number of them: nesting only looks a little way up). */
function linesAbove(value: string, pos: number, max = 80): string[] {
    if (pos === 0) return [];
    const lines = value.substring(0, pos - 1).split('\n');
    return lines.slice(-max);
}

/** Replaces the run of list lines around line `index` of `lines` (already changed) with its renumbered
 *  self, in `target`, and returns where that run's text starts. The lines are the whole document. */
function replaceListRun(target: HTMLTextAreaElement, before: string[], after: string[], index: number): { charStart: number; first: number; run: string[] } {
    const [first, last] = listBlock(after, index);
    const run = renumberOrdered(after.slice(first, last + 1));
    // The same run in the old text: the lines outside it are the same, so it ends the same distance from the end.
    const oldLast = before.length - (after.length - 1 - last) - 1;
    const charStart = before.slice(0, first).reduce((n, l) => n + l.length + 1, 0);
    const oldText = before.slice(first, oldLast + 1).join('\n');
    replaceRange(target, charStart, charStart + oldText.length, run.join('\n'));
    return { charStart, first, run };
}

/** Enter on a list item (bullet, number or task) starts the next one; on an empty one it ends the list
 *  (or moves it out a level). Numbers count up, and the numbers after a new item move up with it. */
function continueList(e: KeyboardEvent<HTMLTextAreaElement>) {
    const target = e.currentTarget;
    if (target.selectionStart !== target.selectionEnd) return;
    const caret = target.selectionStart;
    const { start, end } = lineBounds(target.value, caret);
    const line = target.value.substring(start, end);
    const result = enterOnList(line, caret - start);
    if (result.kind === 'none') return;
    e.preventDefault();
    if (result.kind === 'continue') {
        const item = parseListItem(line)!;
        // Spaces after the caret don't carry over to the start of the new item.
        const gap = /^[ \t]*/.exec(line.slice(caret - start))![0].length;
        if (item.number === null) {
            replaceRange(target, caret, caret + gap, result.insert);
            return;
        }
        // In a numbered list the items below are renumbered in the same edit.
        const before = target.value.split('\n');
        const index = target.value.substring(0, start).split('\n').length - 1;
        const inCaret = caret - start;
        const newItem = result.insert.slice(1) + line.slice(inCaret + gap);
        const after = [...before.slice(0, index), line.slice(0, inCaret), newItem, ...before.slice(index + 1)];
        const { charStart, first, run } = replaceListRun(target, before, after, index);
        const newLineStart = charStart + run.slice(0, index + 1 - first).reduce((n, l) => n + l.length + 1, 0);
        const markerLength = parseListItem(run[index + 1 - first])?.markerLength ?? 0;
        const at = newLineStart + markerLength;
        setTimeout(() => target.setSelectionRange(at, at), 0);
    } else if (result.kind === 'clear') replaceRange(target, start, end, '', start);
    else {
        const to = outdentTarget(linesAbove(target.value, start), line) ?? 0;
        const out = shiftLines([line], to - (parseListItem(line)?.indent.length ?? 0))[0];
        replaceRange(target, start, end, out, start + out.length);
    }
}

/** Ctrl+Enter on a task line ticks or unticks it. */
function toggleTaskDone(e: KeyboardEvent<HTMLTextAreaElement>) {
    const target = e.currentTarget;
    const caret = target.selectionStart;
    const { start, end } = lineBounds(target.value, caret);
    const line = target.value.substring(start, end);
    if (!parseTask(line)) return;
    e.preventDefault();
    replaceRange(target, start, end, toggleDone(line), caret);
}

/** Tab / Shift+Tab: nests a list item under the one above it, or moves it back out. Tab on a blank
 *  line under an item starts a nested one. Anywhere else the key keeps its normal job of moving focus. */
function indentLists(e: KeyboardEvent<HTMLTextAreaElement>) {
    const target = e.currentTarget;
    const value = target.value;
    const selStart = target.selectionStart;
    const selEnd = target.selectionEnd;
    const from = lineBounds(value, selStart).start;
    const to = lineBounds(value, selEnd).end;
    const lines = value.substring(from, to).split('\n');
    const above = linesAbove(value, from);
    const previous = above[above.length - 1];

    // A blank line right under a list item: Tab starts a nested item there.
    if (!e.shiftKey && lines.length === 1 && lines[0].trim() === '' && previous !== undefined) {
        const nested = nestedItemUnder(previous);
        if (nested) {
            e.preventDefault();
            replaceRange(target, from, to, nested, from + nested.length);
        }
        return;
    }

    const content = lines.filter(l => l.trim() !== '');
    if (content.length === 0 || !content.every(l => parseListItem(l))) return;
    e.preventDefault();
    const first = lines.find(l => l.trim() !== '')!;
    const current = parseListItem(first)!.indent.length;
    const wanted = e.shiftKey ? outdentTarget(above, first) : indentTarget(above.length ? previousContent(above) : undefined, first);
    if (wanted === null || wanted === current) return;

    // Every selected line moves by the same amount, so a nested block keeps its shape. In numbered
    // lists the numbers are then redone: an item moved in starts its own list at 1, and one moved out
    // carries on from the list it joins.
    const before = value.split('\n');
    const firstIndex = value.substring(0, from).split('\n').length - 1;
    const after = before.slice();
    after.splice(firstIndex, lines.length, ...shiftLines(lines, wanted - current));
    const { charStart, first: runFirst, run } = replaceListRun(target, before, after, firstIndex);
    const lineStartOf = (index: number) => charStart + run.slice(0, index - runFirst).reduce((n, l) => n + l.length + 1, 0);
    const newFirstStart = lineStartOf(firstIndex);
    if (selStart === selEnd) {
        const oldLen = lines[0].length;
        const newLen = run[firstIndex - runFirst].length;
        const caret = Math.max(newFirstStart, newFirstStart + (selStart - from) + (newLen - oldLen));
        setTimeout(() => target.setSelectionRange(caret, caret), 0);
    } else {
        const lastIndex = firstIndex + lines.length - 1;
        const newLastEnd = lineStartOf(lastIndex) + run[lastIndex - runFirst].length;
        setTimeout(() => target.setSelectionRange(newFirstStart, newLastEnd), 0);
    }
}

/** The nearest non-blank line of `above`. */
function previousContent(above: string[]): string | undefined {
    for (let i = above.length - 1; i >= 0; i--) if (above[i].trim() !== '') return above[i];
    return undefined;
}

const HEADING_PREFIX = /^#{1,6}\s+/;

/** The heading level (1-6) of the line the selection starts on, or 0 when it isn't a heading. */
export function headingLevelAt(target: HTMLTextAreaElement): number {
    const value = target.value;
    const lineStart = value.lastIndexOf('\n', target.selectionStart - 1) + 1;
    const lineEnd = value.indexOf('\n', lineStart);
    const line = value.substring(lineStart, lineEnd === -1 ? value.length : lineEnd);
    const match = /^(#{1,6})\s/.exec(line);
    return match ? match[1].length : 0;
}

/** Makes the selected lines a heading of `level`; choosing the level they already have removes the heading. */
export function applyHeading(target: HTMLTextAreaElement, level: number) {
    const remove = headingLevelAt(target) === level;
    prependLines(target, () => (remove ? '' : '#'.repeat(level) + ' '), HEADING_PREFIX);
}

/** Removes inline formatting (bold, italic, strikethrough, highlight, code, links) and each line's
 *  heading, quote or list marker from the selected text. */
function clearFormatting(target: HTMLTextAreaElement) {
    const start = target.selectionStart;
    const selected = target.value.substring(start, target.selectionEnd);
    if (!selected) return;
    const cleaned = stripMarkdownFormatting(selected);
    if (cleaned === selected) return;
    target.focus();
    document.execCommand('insertText', false, cleaned);
    setTimeout(() => target.setSelectionRange(start, start + cleaned.length), 0);
}

/** Runs a formatting action on the textarea's current selection. */
export function applyMarkdownAction(target: HTMLTextAreaElement, action: MarkdownAction) {
    const value = target.value;
    const start = target.selectionStart;
    const end = target.selectionEnd;

    // Caret on a blank line between two texts: the newlines that give the inserted block a blank line each side.
    const pad = blankLinePadding(value, start, end);

    // Actions that get that spacing here (table and horizontal rule do it in insertBlock, math in insertMath)
    const needsSpacingOnEmptyLine = [
        'blockquote', 'blockquoteSingle', 'blockquoteMulti',
        'bulletList', 'numberedList', 'taskList',
        'calloutNote', 'calloutTip', 'calloutImportant', 'calloutWarning', 'calloutCaution',
        'questionAnswer', 'linkFlashcards', 'link', 'linkToApp', 'image', 'localImage', 'localPdf',
    ];

    if (pad && needsSpacingOnEmptyLine.includes(action)) {
        const insertBefore = pad.before;
        const insertAfter = pad.after;

        if (action === 'linkToApp') {
            const at = padAtCaret(target, pad);
            requestLinkPicker({ textarea: target, start: at, end: at });
            return;
        } else if (action === 'linkFlashcards') {
            const at = padAtCaret(target, pad);
            requestLinkPicker({ textarea: target, start: at, end: at, tab: 'flashcards' });
            return;
        } else if (action === 'link' || action === 'image' || action === 'localImage' || action === 'localPdf') {
            padAtCaret(target, pad);
            wrapSelection(target, action);
            return;
        } else if (action === 'blockquote' || action === 'blockquoteSingle') {
            replaceRange(target, start, end, insertBefore + '> ' + insertAfter, start + insertBefore.length + 2);
            return;
        } else if (action === 'bulletList') {
            replaceRange(target, start, end, insertBefore + '- ' + insertAfter, start + insertBefore.length + 2);
            return;
        } else if (action === 'numberedList') {
            replaceRange(target, start, end, insertBefore + '1. ' + insertAfter, start + insertBefore.length + 3);
            return;
        } else if (action === 'taskList') {
            replaceRange(target, start, end, insertBefore + '- [ ] ' + insertAfter, start + insertBefore.length + 6);
            return;
        } else if (action === 'blockquoteMulti') {
            const text = '> QUOTE\n> \n> — SOURCE';
            replaceRange(target, start, end, insertBefore + text + insertAfter, start + insertBefore.length + text.length);
            return;
        } else if (action === 'questionAnswer') {
            replaceRange(target, start, end, insertBefore + QA_TEMPLATE + insertAfter, start + insertBefore.length + QA_QUESTION.start);
            return;
        } else if (action.startsWith('callout')) {
            const kind = action === 'calloutNote' ? 'NOTE' : action === 'calloutTip' ? 'TIP' : action === 'calloutImportant' ? 'IMPORTANT' : action === 'calloutWarning' ? 'WARNING' : 'CAUTION';
            const text = `> [!${kind}]\n> `;
            replaceRange(target, start, end, insertBefore + text + insertAfter, start + insertBefore.length + text.length);
            return;
        }
    }

    // Headings on a blank line between two texts
    if (pad && /^h[1-6]$/.test(action)) {
        const prefix = '#'.repeat(Number(action[1])) + ' ';
        replaceRange(target, start, end, pad.before + prefix + pad.after, start + pad.before.length + prefix.length);
        return;
    }

    switch (action) {
        case 'linkToApp':
            requestLinkPicker({ textarea: target, start: target.selectionStart, end: target.selectionEnd });
            return;
        case 'blockquote':
        case 'blockquoteSingle':
            return prependLines(target, () => '> ');
        case 'blockquoteMulti':
            return insertMultiQuote(target);
        case 'bulletList':
            return prependLines(target, () => '- ');
        case 'numberedList':
            return prependLines(target, (i) => `${i + 1}. `);
        case 'taskList':
            return toggleTaskList(target);
        case 'table':
            return insertTable(target);
        case 'horizontalRule':
            return insertBlock(target, '---');
        case 'clearFormatting':
            return clearFormatting(target);
        case 'questionAnswer':
            return insertQuestionAnswer(target);
        case 'calloutNote': return insertCallout(target, 'NOTE');
        case 'calloutTip': return insertCallout(target, 'TIP');
        case 'calloutImportant': return insertCallout(target, 'IMPORTANT');
        case 'calloutWarning': return insertCallout(target, 'WARNING');
        case 'calloutCaution': return insertCallout(target, 'CAUTION');
        case 'makeTerm':
            window.dispatchEvent(new CustomEvent('kinesis:make-term', { detail: { textarea: target, start: target.selectionStart, end: target.selectionEnd } }));
            return;
        case 'linkFlashcards':
            requestLinkPicker({ textarea: target, start: target.selectionStart, end: target.selectionEnd, tab: 'flashcards' });
            return;
        default:
            if (action.startsWith('h') && action.length === 2) {
                const level = parseInt(action[1]);
                return applyHeading(target, level);
            }
            return wrapSelection(target, action);
    }
}

// The value/setter arguments are no longer needed (the textarea itself is read), but callers still pass them.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const handleMarkdownKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>, _value?: string, _setter?: (val: string) => void) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') return;

    const target = e.currentTarget;
    const run = (action: MarkdownAction) => {
        e.preventDefault();
        applyMarkdownAction(target, action);
    };

    // Lists (bullets, numbers, tasks): Enter carries on the list, Ctrl+Enter ticks a task, Tab / Shift+Tab nest and un-nest.
    // Not while an input method (composing text) is using these keys.
    if (!e.nativeEvent.isComposing) {
        if (e.key === 'Enter' && !e.altKey) {
            if (e.ctrlKey || e.metaKey) return toggleTaskDone(e);
            if (!e.shiftKey) return continueList(e);
        }
        if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) return indentLists(e);
    }

    if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (!e.shiftKey && !e.altKey) {
            if (key === 'b') run('bold');
            else if (key === 'i') run('italic');
            else if (key === 'h') run('highlight');
            else if (key === 'e') run('code');
            else if (key === 't') run('taskList');
            else if (key === 'k') run('link');
            else if (key === 'l') run('image');
        } else if (e.shiftKey && !e.altKey) {
            if (key === 'x') run('strikethrough');
            else if (key === 'k') run('linkToApp');
            else if (key === 't') run('table');
            else if (key === 'h') run('horizontalRule');
            else if (key === 'l') run('bulletList');
            else if (e.code === 'Digit7' || e.key === '&') run('numberedList');
            else if (e.key === '.' || e.key === '>') run('blockquote');
        } else if (e.altKey && !e.shiftKey) {
            if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
                e.preventDefault();
                applyHeading(target, parseInt(e.key));
            }
        }
    }
};

// ── Right-click menu over selected text ──────────────────────────────────────

export const MARKDOWN_MENU_EVENT = 'kinesis:markdown-menu';

/** What the menu is opened over: selected text, or an empty line (where blocks like tables and rules can go). */
export type MarkdownMenuKind = 'selection' | 'blank';

interface MenuRequestBase {
    /** The selection when the menu was opened (empty for a blank line: the caret). */
    start: number;
    end: number;
    /** Where the menu opens, in viewport coordinates. */
    x: number;
    y: number;
}

/** The formatting menu in a markdown textarea, or `plain` (only Cut, Copy and Paste) in any text field: see
 *  handlePlainContextMenu. */
export type MarkdownMenuRequest =
    | (MenuRequestBase & { kind: MarkdownMenuKind; textarea: HTMLTextAreaElement })
    | (MenuRequestBase & { kind: 'plain'; textarea: HTMLTextAreaElement | HTMLInputElement });

/** Whether `text` is already wrapped in the markers of a wrapping action, so its menu button can show
 *  as on. Italic is checked so that **bold** doesn't also count as italic. */
export function selectionIsWrapped(text: string, action: MarkdownAction): boolean {
    if (action === 'italic') return /^\*[^*](.*[^*])?\*$/s.test(text) || /^\*\*\*.+\*\*\*$/s.test(text);
    if (action === 'bold') return /^\*\*.+\*\*$/s.test(text);
    const detect = patterns[action]?.detect;
    return !!detect && detect.test(text);
}

/** onContextMenu for a markdown textarea. The formatting menu (the single MarkdownContextMenu in
 *  App answers) opens over selected text and on an empty line. Anywhere else, and in read-only text,
 *  it's the plain Cut / Copy / Paste menu instead (the browser's own menu is off everywhere, see main.tsx). */
export const handleMarkdownContextMenu = (e: MouseEvent<HTMLTextAreaElement>) => {
    const textarea = e.currentTarget;
    if (textarea.readOnly || textarea.disabled) return handlePlainContextMenu(e);
    const { selectionStart: start, selectionEnd: end } = textarea;
    let kind: MarkdownMenuKind;
    if (start !== end) {
        kind = 'selection';
    } else {
        const { start: lineStart, end: lineEnd } = lineBounds(textarea.value, start);
        if (textarea.value.substring(lineStart, lineEnd).trim() !== '') return handlePlainContextMenu(e);
        kind = 'blank';
    }
    e.preventDefault();
    window.dispatchEvent(new CustomEvent<MarkdownMenuRequest>(MARKDOWN_MENU_EVENT, {
        detail: { textarea, kind, start, end, x: e.clientX, y: e.clientY },
    }));
};

/** onContextMenu for a plain text field (a name, a URL, a search box): the same menu with the markdown taken
 *  out, just Cut and Copy (with text selected) and Paste (when the field can be typed in). */
export const handlePlainContextMenu = (e: MouseEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const field = e.currentTarget;
    if (field.disabled) return;
    const start = field.selectionStart ?? 0;
    const end = field.selectionEnd ?? start;
    if (start === end && field.readOnly) return; // nothing to copy, nowhere to paste
    e.preventDefault();
    window.dispatchEvent(new CustomEvent<MarkdownMenuRequest>(MARKDOWN_MENU_EVENT, {
        detail: { textarea: field, kind: 'plain', start, end, x: e.clientX, y: e.clientY },
    }));
};
