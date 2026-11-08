import { openPath } from "@tauri-apps/plugin-opener";
import { openExternalUrl } from "../api";
import { isLocalSrc, localSrcToPath } from "./local-paths";

type ExternalLinkGuard = (url: string, title: string) => void;

let guard: ExternalLinkGuard | null = null;

/** App registers the handler that confirms before opening an external site. Returns an unregister function. */
export function setExternalLinkGuard(fn: ExternalLinkGuard | null): () => void {
    guard = fn;
    return () => { if (guard === fn) guard = null; };
}

/** True for http/https URLs — the only ones that get the warning dialog. Other schemes
 *  (e.g. "kinesis://") and local paths / asset URLs open straight through without confirmation. */
export function isExternalUrl(url: string): boolean {
    if (isLocalSrc(url) || localSrcToPath(url) !== null) return false;
    return /^https?:\/\//i.test(url);
}

/** Opens `url`, asking first if it's an external website and a guard has been registered.
 *  Local files and asset URLs are opened directly via the OS default handler (openPath).
 *  Non-http URLs (like kinesis://) and un-guarded calls skip the prompt and open directly. */
export function openExternalUrlGuarded(url: string, title?: string): void {
    const local = localSrcToPath(url);
    if (local) {
        void openPath(local).catch(() => {
            void openExternalUrl(url);
        });
        return;
    }
    if (!isExternalUrl(url)) { void openExternalUrl(url); return; }
    if (guard) { guard(url, title ?? url); } else { void openExternalUrl(url); }
}

