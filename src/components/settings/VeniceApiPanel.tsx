import { AlertCircle, Check, Info } from "lucide-react";
import { useEffect, useState } from "react";
import {
    getKeyStatus, getSetting, getVeniceApiKey, getVenicePrompt, setSetting,
    setVenicePrompt as saveVenicePromptCmd, type KeyStatus,
} from "../../api";
import { useLockedSettings, LOCKED_TITLE } from "../../hooks/useLockedSettings";
import { DEFAULT_VENICE_MODEL, validateVeniceMaxTokens } from "../../lib/venice";
import { ApiKeyField } from "./ApiKeyField";
import { ApiPanelHeading, API_GUIDES } from "./ApiPanelHeading";
import { settingsSecondaryBtn } from "./buttons";
import { PromptEditor, TooltipLightbulb } from "./pluginShared";

/** Venice AI: the API key, which model to use, and the prompt template for cloud summaries. */
export function VeniceApiPanel() {
    const [hasKey, setHasKey] = useState(false);
    const [keyStatus, setKeyStatus] = useState<KeyStatus | null>(null);
    const [prompt, setPrompt] = useState("");
    const [promptDirty, setPromptDirty] = useState(false);
    const [model, setModel] = useState(DEFAULT_VENICE_MODEL);
    const [modelInput, setModelInput] = useState("");
    const [modelSaved, setModelSaved] = useState(false);
    const [modelBusy, setModelBusy] = useState(false);
    const [maxTokens, setMaxTokens] = useState("");
    const [maxTokensInput, setMaxTokensInput] = useState("");
    const [maxTokensSaved, setMaxTokensSaved] = useState(false);
    const [maxTokensBusy, setMaxTokensBusy] = useState(false);
    // Why a save failed, shown in the box it belongs to.
    const [modelError, setModelError] = useState<string | null>(null);
    const [maxTokensError, setMaxTokensError] = useState<string | null>(null);
    const [optionsError, setOptionsError] = useState<string | null>(null);
    // Seeded true/false respectively at DB init (see schema.rs), so a missing row shouldn't
    // normally happen — the ?? fallback just keeps a stale/pre-migration database from reading as
    // unset instead of its documented default.
    const [stripQuotes, setStripQuotes] = useState<boolean | null>(null);
    const [stripEmojis, setStripEmojis] = useState<boolean | null>(null);
    const [aliasAwarenessEnabled, setAliasAwarenessEnabled] = useState<boolean | null>(null);
    const isLocked = useLockedSettings();
    const modelLocked = isLocked("venice_model");
    const maxTokensLocked = isLocked("venice_max_tokens");
    const stripQuotesLocked = isLocked("stripQuoteblockQuotes");
    const stripEmojisLocked = isLocked("stripHeaderEmojis");
    const aliasAwarenessLocked = isLocked("aliasAwarenessEnabled");

    useEffect(() => {
        getKeyStatus().then(setKeyStatus).catch(() => {});
        getVeniceApiKey().then(k => setHasKey(!!k));
        getVenicePrompt().then(setPrompt);
        getSetting("venice_model").then(m => {
            const resolved = m && m.trim() ? m : DEFAULT_VENICE_MODEL;
            setModel(resolved);
            setModelInput(resolved);
        });
        getSetting("venice_max_tokens").then(v => {
            const checked = validateVeniceMaxTokens(v ?? "");
            const resolved = checked.value ?? "";
            setMaxTokens(resolved);
            setMaxTokensInput(resolved);
        });
        getSetting("stripQuoteblockQuotes").then(v => setStripQuotes(v == null ? true : v === "true"));
        getSetting("stripHeaderEmojis").then(v => setStripEmojis(v === "true"));
        getSetting("aliasAwarenessEnabled").then(v => setAliasAwarenessEnabled(v === "true"));
    }, []);

    const toggle = async (
        key: "stripQuoteblockQuotes" | "stripHeaderEmojis" | "aliasAwarenessEnabled",
        next: boolean,
        apply: (v: boolean) => void,
    ) => {
        apply(next); // Shown at once; reverted below if the write fails.
        setOptionsError(null);
        try {
            await setSetting(key, next.toString());
        } catch {
            apply(!next);
            setOptionsError("Couldn't save that option. Please try again.");
        }
    };

    const saveModel = async () => {
        const next = modelInput.trim() || DEFAULT_VENICE_MODEL;
        setModelBusy(true);
        setModelError(null);
        try {
            await setSetting("venice_model", next);
            setModel(next);
            setModelInput(next);
            setModelSaved(true);
            window.setTimeout(() => setModelSaved(false), 1500);
        } catch {
            setModelError("Couldn't save the model. Please try again.");
        } finally {
            setModelBusy(false);
        }
    };

    const maxTokensValidation = validateVeniceMaxTokens(maxTokensInput);
    const maxTokensDirty = maxTokensValidation.value !== null && maxTokensValidation.value !== maxTokens;
    const displayedMaxTokensError = maxTokensValidation.error ?? maxTokensError;

    const persistMaxTokens = async (raw: string) => {
        const checked = validateVeniceMaxTokens(raw);
        if (checked.value === null) {
            setMaxTokensError(checked.error);
            return;
        }
        const next = checked.value;
        setMaxTokensBusy(true);
        setMaxTokensError(null);
        try {
            await setSetting("venice_max_tokens", next);
            setMaxTokens(next);
            setMaxTokensInput(next);
            setMaxTokensSaved(true);
            window.setTimeout(() => setMaxTokensSaved(false), 1500);
        } catch {
            setMaxTokensError("Couldn't save max tokens. Please try again.");
        } finally {
            setMaxTokensBusy(false);
        }
    };

    const savePrompt = async () => {
        await saveVenicePromptCmd(prompt);
        setPromptDirty(false);
    };

    return (
        <div className="space-y-6">
            <div>
                <ApiPanelHeading
                    title="Venice AI"
                    guideUrl={API_GUIDES.venice.url}
                    costNote={API_GUIDES.venice.costNote}
                />
                <p className="text-xs text-[#aaaaaa] mb-4">Powers cloud summaries and AI image generation.</p>

                {keyStatus?.venice.licensed && (
                    <div className="mb-4 flex items-start gap-2 text-blue-300 bg-blue-900/10 border border-blue-500/30 rounded-lg px-3 py-2.5 text-xs leading-relaxed">
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                            Covered by {keyStatus.server_name || "your sync server"}'s license, so you don't need your own key.
                            {keyStatus.venice.own_key && !keyStatus.venice.via_license ? " Your own key is used instead." : ""}
                        </span>
                    </div>
                )}

                <ApiKeyField
                    hasKey={hasKey}
                    placeholder="Paste your Venice API key"
                    onSave={async (key) => { await setSetting("venice_api_key", key); setHasKey(true); }}
                    onRemove={async () => { await setSetting("venice_api_key", ""); setHasKey(false); }}
                />
            </div>

            <div className="bg-black/20 p-4 rounded-lg border border-[#303030]">
                <div className="flex items-center gap-2 mb-3">
                    <span className="text-xs font-bold text-white">Venice Model</span>
                </div>
                <p className="text-[10px] text-[#aaaaaa] mb-3">
                    Venice periodically renames or retires models (e.g. an older GLM release in favor of a newer one). If summaries start failing, check Venice's current model list and update this.
                </p>
                <div className="flex items-center gap-2">
                    <input
                        type="text"
                        placeholder={DEFAULT_VENICE_MODEL}
                        value={modelInput}
                        onChange={(e) => setModelInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter" && !modelLocked) void saveModel(); }}
                        disabled={modelLocked}
                        title={modelLocked ? LOCKED_TITLE : undefined}
                        className="flex-1 bg-[#1a1a1a] border border-[#303030] hover:border-[#505050] outline-none rounded-lg px-3 py-2 text-[11px] text-white placeholder-[#444] transition-colors font-mono disabled:opacity-50"
                    />
                    <button
                        onClick={saveModel}
                        disabled={modelLocked || modelBusy || !modelInput.trim() || modelInput.trim() === model}
                        className={`${settingsSecondaryBtn} shrink-0`}
                    >
                        {modelSaved ? <Check className="w-3.5 h-3.5" /> : "Save"}
                    </button>
                </div>
                {modelError && <SaveError message={modelError} />}

                <div className="mt-4 pt-4 border-t border-[#303030]">
                    <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-bold text-white">Max Tokens</span>
                        <span className="text-[10px] text-[#888888]">
                            {maxTokens ? `Override: ${Number(maxTokens).toLocaleString()}` : "Using model default"}
                        </span>
                    </div>
                    <p className="text-[10px] text-[#aaaaaa] mb-3">
                        Optional positive integer override for the model&apos;s <span className="font-mono">max_tokens</span> output limit (for example, <span className="font-mono">131072</span> for large transcripts). Leave blank to use the model&apos;s default, and check Venice&apos;s model docs for your chosen model&apos;s valid maximum.
                    </p>
                    <div className="flex items-center gap-2">
                        <input
                            type="text"
                            inputMode="numeric"
                            placeholder="Model default (e.g. 131072)"
                            value={maxTokensInput}
                            onChange={(e) => {
                                setMaxTokensInput(e.target.value);
                                setMaxTokensError(null);
                            }}
                            onKeyDown={(e) => { if (e.key === "Enter" && !maxTokensLocked) void persistMaxTokens(maxTokensInput); }}
                            disabled={maxTokensLocked}
                            title={maxTokensLocked ? LOCKED_TITLE : undefined}
                            className="flex-1 bg-[#1a1a1a] border border-[#303030] hover:border-[#505050] outline-none rounded-lg px-3 py-2 text-[11px] text-white placeholder-[#444] transition-colors font-mono disabled:opacity-50"
                        />
                        {maxTokens !== "" && !maxTokensLocked && (
                            <button
                                type="button"
                                onClick={() => void persistMaxTokens("")}
                                disabled={maxTokensBusy}
                                className={`${settingsSecondaryBtn} shrink-0`}
                            >
                                Reset
                            </button>
                        )}
                        <button
                            onClick={() => void persistMaxTokens(maxTokensInput)}
                            disabled={maxTokensLocked || maxTokensBusy || !maxTokensDirty}
                            className={`${settingsSecondaryBtn} shrink-0`}
                        >
                            {maxTokensSaved ? <Check className="w-3.5 h-3.5" /> : "Save"}
                        </button>
                    </div>
                    {displayedMaxTokensError && <SaveError message={displayedMaxTokensError} />}
                </div>
            </div>

            <PromptEditor
                label="Cloud Prompt Template (Default)"
                value={prompt}
                onChange={(v) => { setPrompt(v); setPromptDirty(true); }}
                onSave={savePrompt}
                dirty={promptDirty}
                hint={<TooltipLightbulb />}
            />

            <div className="bg-black/20 p-4 rounded-lg border border-[#303030]">
                <div className="flex items-center gap-2 mb-3">
                    <span className="text-xs font-bold text-white">Pre-Processing Options</span>
                </div>
                <div className="space-y-3">
                    <label
                        className={`flex items-start gap-3 ${aliasAwarenessLocked ? 'opacity-50' : 'cursor-pointer'}`}
                        title={aliasAwarenessLocked ? LOCKED_TITLE : undefined}
                    >
                        <input
                            type="checkbox"
                            checked={aliasAwarenessEnabled ?? false}
                            disabled={aliasAwarenessLocked || aliasAwarenessEnabled === null}
                            onChange={(e) => void toggle("aliasAwarenessEnabled", e.target.checked, setAliasAwarenessEnabled)}
                            className="mt-0.5 shrink-0 cursor-pointer"
                        />
                        <span>
                            <span className="block text-xs font-bold text-white">Enable Alias Awareness</span>
                            <span className="block text-[11px] text-[#888888] mt-0.5 leading-relaxed">
                                Includes an alias to the channel name in the cloud prompt (when applicable) to help the AI identify names more accurately.
                            </span>
                        </span>
                    </label>
                </div>
                {optionsError && <SaveError message={optionsError} />}
            </div>

            <div className="bg-black/20 p-4 rounded-lg border border-[#303030]">
                <div className="flex items-center gap-2 mb-3">
                    <span className="text-xs font-bold text-white">Post-Processing Options</span>
                </div>
                <p className="text-[10px] text-[#aaaaaa] mb-3">
                    Applied once, right when Venice generates a summary.
                </p>
                <div className="space-y-3">
                    <label
                        className={`flex items-start gap-3 ${stripQuotesLocked ? 'opacity-50' : 'cursor-pointer'}`}
                        title={stripQuotesLocked ? LOCKED_TITLE : undefined}
                    >
                        <input
                            type="checkbox"
                            checked={stripQuotes ?? true}
                            disabled={stripQuotesLocked || stripQuotes === null}
                            onChange={(e) => void toggle("stripQuoteblockQuotes", e.target.checked, setStripQuotes)}
                            className="mt-0.5 shrink-0 cursor-pointer"
                        />
                        <span>
                            <span className="block text-xs font-bold text-white">Strip extra quotes in quoteblocks</span>
                            <span className="block text-[11px] text-[#888888] mt-0.5 leading-relaxed">
                                A markdown quoteblock already shows by default its content as quoted, so strip any quotes that Venice tries to insert.
                            </span>
                        </span>
                    </label>
                    <label
                        className={`flex items-start gap-3 ${stripEmojisLocked ? 'opacity-50' : 'cursor-pointer'}`}
                        title={stripEmojisLocked ? LOCKED_TITLE : undefined}
                    >
                        <input
                            type="checkbox"
                            checked={stripEmojis ?? false}
                            disabled={stripEmojisLocked || stripEmojis === null}
                            onChange={(e) => void toggle("stripHeaderEmojis", e.target.checked, setStripEmojis)}
                            className="mt-0.5 shrink-0 cursor-pointer"
                        />
                        <span>
                            <span className="block text-xs font-bold text-white">Strip leading emojis</span>
                            <span className="block text-[11px] text-[#888888] mt-0.5 leading-relaxed">
                                Removes a leading emoji from headers, paragraphs, list items, and quoteblocks. Leaves emojis in the middle/end of a line alone.
                            </span>
                        </span>
                    </label>
                </div>
                {optionsError && <SaveError message={optionsError} />}
            </div>
        </div>
    );
}

/** A failed save, in the same red box as an API key's error (ApiKeyField). */
function SaveError({ message }: { message: string }) {
    return (
        <div className="mt-3 flex items-start gap-2 text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="text-xs">{message}</span>
        </div>
    );
}
