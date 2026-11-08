import { convertFileSrc } from '@tauri-apps/api/core';

const WINDOWS_PATH = /^[A-Za-z]:[\\/]/;   // C:\Users\me\a.png or C:/Users/me/a.png
const UNC_PATH = /^\\\\/;                  // \\server\share\a.png
const POSIX_PATH = /^\/(?!\/)/;            // /home/me/a.png, /Users/me/a.png (Linux and macOS)

function safeDecode(s: string): string {
    try {
        return decodeURIComponent(s);
    } catch {
        // Fallback for strings containing raw '%' that are not part of valid %XX encodings
        return s.replace(/%([0-9A-Fa-f]{2})/g, (match, hex) => {
            try {
                return decodeURIComponent('%' + hex);
            } catch {
                return match;
            }
        });
    }
}

/** An image or document address that is a path on this computer, as a URL the webview can load (Tauri's asset
 *  protocol). `null` when it isn't a local path, so the normal handling applies. */
export function localPathToSrc(raw: string): string | null {
    let p = raw.trim();
    if (p.startsWith('<') && p.endsWith('>')) {
        p = p.slice(1, -1).trim();
    }
    if (/^file:\/\//i.test(p)) {
        p = p.replace(/^file:\/\/(localhost)?/i, '');
        if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1); // file:///C:/x -> C:/x
    }
    p = safeDecode(p);
    if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1); // in case decode revealed /C:/

    if (WINDOWS_PATH.test(p)) {
        p = p.replace(/\\/g, '/');
        return convertFileSrc(p);
    }
    if (UNC_PATH.test(p) || POSIX_PATH.test(p)) {
        return convertFileSrc(p);
    }
    return null;
}

/** Whether an image or document `src` is one of this computer's files, after localPathToSrc has turned it into Tauri's asset URL
 *  (http://asset.localhost/... on Windows, asset://localhost/... on macOS and Linux). By the time a component's `img`
 *  sees `src`, markdownUrlTransform has already run, so the original path is gone and only this form is left. */
export function isLocalSrc(src: string | undefined): boolean {
    return !!src && /^(asset:\/\/localhost\/|https?:\/\/asset\.localhost(?::\d+)?\/)/i.test(src);
}

/** Converts an asset URL (or local file path / file:// URL) back to a decoded local filesystem path,
 *  or null if it's not a local path. Handles percent-encoded spaces, underscores, hyphens, and other
 *  characters so local links can be opened with the OS default application. */
export function localSrcToPath(src: string | undefined): string | null {
    if (!src) return null;
    let p = src.trim();
    if (p.startsWith('<') && p.endsWith('>')) {
        p = p.slice(1, -1).trim();
    }
    if (isLocalSrc(p)) {
        p = p.replace(/^(?:asset:\/\/localhost\/|https?:\/\/asset\.localhost(?::\d+)?\/)/i, '');
        p = safeDecode(p);
        if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
        return p;
    }
    if (/^file:\/\//i.test(p)) {
        p = p.replace(/^file:\/\/(localhost)?/i, '');
        if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
        p = safeDecode(p);
        if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
        return p;
    }
    const decoded = safeDecode(p);
    if (WINDOWS_PATH.test(decoded) || UNC_PATH.test(decoded) || POSIX_PATH.test(decoded)) {
        let res = decoded;
        if (/^\/[A-Za-z]:/.test(res)) res = res.slice(1);
        return res;
    }
    if (WINDOWS_PATH.test(p) || UNC_PATH.test(p) || POSIX_PATH.test(p)) {
        return p;
    }
    return null;
}