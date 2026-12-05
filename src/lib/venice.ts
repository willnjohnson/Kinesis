// Kept in sync with the backend default (venice.rs's DEFAULT_VENICE_MODEL / schema.rs's
// "venice_model" seed value). Venice renames/deprecates models over time (e.g. "GLM 5.1" vs
// "GLM 5.2"), which is exactly why this is a free-text field rather than a hardcoded dropdown —
// the user can switch models the moment Venice changes its lineup, without waiting on an app
// update.
export const DEFAULT_VENICE_MODEL = "zai-org-glm-5";

export interface VeniceMaxTokensCheck {
    /** Normalized value to persist ("" for model default, or canonical positive integer string). */
    value: string | null;
    /** Parsed positive integer, or null when using the model default or invalid. */
    parsed: number | null;
    /** Validation error when non-empty input is not a positive safe integer. */
    error: string | null;
}

/** Validates the optional Venice `max_tokens` override: blank means model default; otherwise a positive integer. */
export function validateVeniceMaxTokens(raw: string): VeniceMaxTokensCheck {
    const trimmed = raw.trim();
    if (!trimmed) {
        return { value: "", parsed: null, error: null };
    }
    if (!/^\d+$/.test(trimmed)) {
        return {
            value: null,
            parsed: null,
            error: "Max tokens must be a positive whole number, or leave blank to use the model's default.",
        };
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        return {
            value: null,
            parsed: null,
            error: "Max tokens must be a positive whole number greater than 0.",
        };
    }
    return { value: String(parsed), parsed, error: null };
}
