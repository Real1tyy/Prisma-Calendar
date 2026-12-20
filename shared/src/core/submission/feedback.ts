import { SubmitPluginFeedbackBody, submitPluginFeedbackBodyEmailMax } from "../../generated/billing-api-zod/zod";
import { clampTextLength } from "../../utils/string/unicode";
import type { HealthReportRow } from "../diagnostics/health";
import type { DebugBundle } from "../logging/debug-bundle";
import { redact, redactText } from "../logging/redact";
import type { FeedbackSubmission, FeedbackType, ScreenshotAttachment } from "./types";

/**
 * Caps exist because the backend is small and a screenshot is the one thing a
 * user can attach that is orders of magnitude larger than everything else. They
 * are enforced at attach time so the user hears "that one is too big" while
 * they can still do something about it, not after a failed POST.
 */
export const FEEDBACK_MAX_TEXT_CHARS = 4000;
export const FEEDBACK_MAX_SCREENSHOTS = 3;
export const FEEDBACK_MAX_SCREENSHOT_BYTES = 2_000_000;
export const FEEDBACK_MAX_ATTACHMENT_BYTES = 5_000_000;
export const FEEDBACK_MAX_EMAIL_CHARS = submitPluginFeedbackBodyEmailMax;

/**
 * An empty value is acceptable — the field is optional. Anything else must pass
 * the worker's own rule, taken from the generated contract, so the modal never
 * lets through an address that would come back as a `400` after Send.
 */
export function isAcceptableReplyEmail(email: string): boolean {
	const trimmed = email.trim();
	return trimmed === "" || SubmitPluginFeedbackBody.shape.email.safeParse(trimmed).success;
}

function megabytes(bytes: number): string {
	return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export type ScreenshotAcceptance<T extends ScreenshotAttachment> =
	| { readonly ok: true; readonly screenshots: T[] }
	| { readonly ok: false; readonly message: string };

/**
 * Decides whether one more image fits, returning the new list or the sentence
 * to show the user. Pure so the modal owns no cap arithmetic of its own, and
 * generic so a caller can carry its own render key on each attachment.
 */
export function acceptScreenshot<T extends ScreenshotAttachment>(
	attached: readonly T[],
	candidate: T
): ScreenshotAcceptance<T> {
	if (!candidate.mimeType.startsWith("image/")) {
		return { ok: false, message: `${candidate.name} isn't an image — only screenshots can be attached.` };
	}
	if (attached.length >= FEEDBACK_MAX_SCREENSHOTS) {
		return { ok: false, message: `You can attach up to ${FEEDBACK_MAX_SCREENSHOTS} screenshots.` };
	}
	if (candidate.byteSize > FEEDBACK_MAX_SCREENSHOT_BYTES) {
		return {
			ok: false,
			message: `${candidate.name} is ${megabytes(candidate.byteSize)} — each screenshot must stay under ${megabytes(FEEDBACK_MAX_SCREENSHOT_BYTES)}.`,
		};
	}
	const total = attached.reduce((sum, shot) => sum + shot.byteSize, 0) + candidate.byteSize;
	if (total > FEEDBACK_MAX_ATTACHMENT_BYTES) {
		return {
			ok: false,
			message: `Attachments would total ${megabytes(total)} — the limit is ${megabytes(FEEDBACK_MAX_ATTACHMENT_BYTES)}.`,
		};
	}
	return { ok: true, screenshots: [...attached, candidate] };
}

export interface FeedbackDraft {
	type: FeedbackType;
	text: string;
	/** The Doctor's rows. Independent of `debugBundle` — the user opts into each separately. */
	health?: readonly HealthReportRow[] | undefined;
	debugBundle?: DebugBundle | undefined;
	screenshots?: readonly ScreenshotAttachment[] | undefined;
	/** The user's explicit "share real names with someone I trust" choice. Secrets go either way. */
	fullDetail?: boolean | undefined;
	/** Where to reply. Blank means no reply is wanted, and is dropped. */
	email?: string | undefined;
}

/**
 * The one gate every feedback payload passes on its way off the device.
 *
 * Redaction lives here rather than in the bundle builder so there is exactly
 * one place to audit: the bundle is deep-redacted (paths hashed, frontmatter
 * values elided, secrets gone), the user's own prose keeps its detail but still
 * loses anything credential-shaped, and a screenshot arrives stripped of the
 * file name it was attached under. See [[decision-observability-privacy-posture]].
 */
export function buildFeedbackSubmission({
	type,
	text,
	health,
	debugBundle,
	screenshots,
	fullDetail = false,
	email,
}: FeedbackDraft): FeedbackSubmission {
	const trimmed = clampTextLength(text.trim(), FEEDBACK_MAX_TEXT_CHARS);
	const replyTo = email?.trim() ?? "";
	return {
		type,
		// The user wrote this deliberately, so paths and note names stay; rule 1
		// (secrets) is not optional and applies anyway.
		text: redactText(trimmed, { fullDetail: true }),
		// A check's `detail` is a sentence we wrote, but it interpolates live state
		// — a directory name, a licence message — so it goes through the same gate.
		...(health !== undefined && health.length > 0
			? { health: redact(health, { fullDetail }) as HealthReportRow[] }
			: {}),
		// `redact` preserves JSON-ish structure, so the bundle keeps its shape.
		...(debugBundle !== undefined ? { debugBundle: redact(debugBundle, { fullDetail }) as DebugBundle } : {}),
		...(screenshots !== undefined && screenshots.length > 0
			? {
					screenshots: screenshots.map(({ mimeType, dataBase64, byteSize }) => ({
						mimeType,
						dataBase64,
						byteSize,
					})),
				}
			: {}),
		// Not redacted: the address is the one value this field exists to send.
		...(replyTo !== "" ? { email: replyTo } : {}),
	};
}
