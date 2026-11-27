import {
	acceptScreenshot,
	buildFeedbackSubmission,
	FEEDBACK_MAX_EMAIL_CHARS,
	FEEDBACK_MAX_SCREENSHOTS,
	FEEDBACK_TYPES,
	isAcceptableReplyEmail,
	serializeForExport,
	type DebugBundle,
	type FeedbackSubmission,
	type FeedbackType,
	type HealthReportRow,
	type ScreenshotAttachment,
	type SubmissionResult,
} from "@real1ty/obsidian-plugins";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent } from "react";

import { useScoped } from "../contexts/theme-context";
import { useFocusOnMount } from "../hooks/focus";
import { useModEnterToSubmit } from "../hooks/keyboard";
import { useScopedStyles } from "../hooks/styles/use-styles";
import { Button } from "../primitives/atoms/button";
import { ObsidianIcon } from "../primitives/atoms/obsidian-icon";
import { cx } from "../utils/cx";
import { PrivacyDisclaimer } from "../widgets/privacy-disclaimer/privacy-disclaimer";
import { registerActiveFeedbackReport } from "./active-feedback-report";
import { buildFeedbackStyles } from "./feedback-modal.styles";
import { ImageLightbox } from "./image-lightbox";
import type { PreservedFormApi } from "./preserved-form";

const TYPE_LABELS: Record<FeedbackType, string> = {
	bug: "Bug report",
	feature: "Feature request",
	general: "Feedback",
};

const TYPE_PLACEHOLDERS: Record<FeedbackType, string> = {
	bug: "What were you doing, what happened, and what did you expect instead? Steps that reproduce it help most.",
	feature: "What would you like to be able to do — and what would it let you get done?",
	general: "What's working, what isn't, what would you change?",
};

/** One line under the title, telling the user what this form is for at all. */
const TYPE_INTROS: Record<FeedbackType, string> = {
	bug: "Tell me what went wrong. Reports go straight to me, with the context needed to track it down.",
	feature: "Tell me what's missing. Requests shape what gets built next.",
	general: "Tell me what you think. Every message is read.",
};

/** `form` collects, `sending` is in flight, `sent` is terminal — and terminal is what blocks a double submit. */
type Phase = "form" | "sending" | "sent";

/** How — if at all — I can answer the report that was just sent. */
type ReplyChannel = { via: "license" } | { via: "email"; address: string } | { via: "none" };

// First person on purpose: one maintainer reads these, and saying so plainly is
// worth more than describing the arrangement in the third person.
function thanksBody(channel: ReplyChannel): string {
	const read = "I read every single one of these, and it shapes what gets worked on next.";
	switch (channel.via) {
		case "license":
			return `${read} It's linked to your Pro account, so if I have a question or an answer, I'll reach you there. Thank you once again.`;
		case "email":
			return `${read} If I have a question or an answer, I'll write to ${channel.address}. Thank you once again.`;
		case "none":
			return `${read} Without an email I can't reply here, so if you need an answer, please ask on GitHub. Thank you once again.`;
	}
}

export interface FeedbackModalProps {
	/** UTM-tracked privacy page. Omitted when the plugin publishes none, which hides the disclaimer. */
	privacyUrl?: string | undefined;
	/**
	 * Snapshots the Doctor's verdict. Omitted when the plugin registers no health
	 * checks — then there is nothing to attach and the checkbox does not render.
	 */
	captureHealth?: (() => readonly HealthReportRow[]) | undefined;
	/**
	 * Snapshots the debug context. Omitted when the plugin wired no log service —
	 * then there is nothing to attach and the checkbox does not render.
	 */
	captureDebugBundle?: (() => DebugBundle) | undefined;
	/** Whether this verified Pro install can attach its license key. */
	licenseAttributionAvailable?: boolean | undefined;
	/** Posts the assembled payload. Returns a typed result — it never throws. */
	submit: (submission: FeedbackSubmission, includeLicenseKey: boolean) => Promise<SubmissionResult>;
	/**
	 * The report itself, owned by the preserved-form shell: this component holds
	 * no draft state of its own, which is what makes leaving lossless without it
	 * knowing anything about how it was left ([[knowledge-preserved-form-state]]).
	 */
	form: PreservedFormApi<FeedbackFormState>;
}

/** Two pastes of the same clipboard image are indistinguishable, so the render key is minted, not derived. */
export type AttachedScreenshot = ScreenshotAttachment & { id: string };

/**
 * Everything the user has entered, in one object — because minimize has to hand
 * the whole report to the host and get it back intact, and a field that lives
 * only as a local `useState` is a field that silently doesn't survive
 * ([[spec-feedback-commands-and-screenshot-capture]] R7).
 */
export interface FeedbackFormState {
	type: FeedbackType;
	text: string;
	/** The Doctor's verdict. Independent of `includeDebug` — one is the diagnosis, the other the evidence. */
	includeHealth: boolean;
	includeDebug: boolean;
	includeLicenseKey: boolean;
	/** Kept even while the field is hidden, so ticking the license box back off restores it. */
	email: string;
	fullDetail: boolean;
	screenshots: AttachedScreenshot[];
	/** A rejected attachment survives minimize, so the user still learns why it isn't there. */
	attachError: string | null;
}

function dataUrlOf(shot: ScreenshotAttachment): string {
	return `data:${shot.mimeType};base64,${shot.dataBase64}`;
}

/** Strips the `data:<mime>;base64,` prefix a `FileReader` result carries. */
function base64Of(dataUrl: string): string {
	const comma = dataUrl.indexOf(",");
	return comma === -1 ? "" : dataUrl.slice(comma + 1);
}

function readImage(file: File): Promise<AttachedScreenshot> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(new Error(`Couldn't read ${file.name}.`));
		reader.onload = () =>
			resolve({
				id: crypto.randomUUID(),
				name: file.name,
				mimeType: file.type,
				dataBase64: base64Of(typeof reader.result === "string" ? reader.result : ""),
				byteSize: file.size,
			});
		reader.readAsDataURL(file);
	});
}

export const FeedbackModalContent = memo(function FeedbackModalContent({
	privacyUrl,
	captureHealth,
	captureDebugBundle,
	licenseAttributionAvailable = false,
	submit,
	form,
}: FeedbackModalProps) {
	const { cls, tid } = useScopedStyles("feedback", buildFeedbackStyles);
	const { patch, setState, finish, close: onClose } = form;
	const { type, text, includeHealth, includeDebug, includeLicenseKey, email, fullDetail, screenshots, attachError } =
		form.state;

	// A license key already names an account to answer, so the email is asked for
	// only when no key will ride along — including when a Pro user clears the box
	// ([[spec-optional-reply-email-on-feedback-when-no-license-key-is-attached]]).
	const attachesLicense = licenseAttributionAvailable && includeLicenseKey;
	const emailInvalid = !attachesLicense && !isAcceptableReplyEmail(email);

	// Named setters over the shell's one state object, so the form reads the same
	// as it would with its own `useState` — the difference is only in who owns it.
	const setText = useCallback((next: string) => patch({ text: next }), [patch]);
	const setIncludeHealth = useCallback((next: boolean) => patch({ includeHealth: next }), [patch]);
	const setIncludeDebug = useCallback((next: boolean) => patch({ includeDebug: next }), [patch]);
	const setIncludeLicenseKey = useCallback((next: boolean) => patch({ includeLicenseKey: next }), [patch]);
	const setEmail = useCallback((next: string) => patch({ email: next }), [patch]);
	const setFullDetail = useCallback((next: boolean) => patch({ fullDetail: next }), [patch]);
	const setAttachError = useCallback((next: string | null) => patch({ attachError: next }), [patch]);
	const setScreenshots = useCallback(
		(next: AttachedScreenshot[] | ((current: AttachedScreenshot[]) => AttachedScreenshot[])) =>
			setState((current) => ({
				...current,
				screenshots: typeof next === "function" ? next(current.screenshots) : next,
			})),
		[setState]
	);

	// Ephemeral: none of it is worth carrying across a close.
	const [preview, setPreview] = useState<AttachedScreenshot | null>(null);
	const [phase, setPhase] = useState<Phase>("form");
	const [sentChannel, setSentChannel] = useState<ReplyChannel>({ via: "none" });
	// Every address is malformed halfway through typing it, so the complaint
	// waits until the user leaves the field; Submit stays gated either way.
	const [editingEmail, setEditingEmail] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const textRef = useRef<HTMLTextAreaElement | null>(null);

	// Guards a second click landing in the same tick as the first, before the
	// `sending` phase has re-rendered the disabled button.
	const inFlightRef = useRef(false);

	// The description is the only thing the user must supply, so the report opens
	// with the cursor in it. `autoFocus` is not enough: a report re-opened from a
	// command or from the capture bar arrives while Obsidian is still activating
	// the leaf behind it, and that activation takes the focus back a beat later —
	// so this keeps re-claiming it briefly, and stands down the moment the user
	// clicks or types anywhere.
	useFocusOnMount(textRef, { policy: "always", retryMs: 500 });

	// Captured once per toggle rather than at send time, so what the user reviews
	// below the checkbox is byte-for-byte what leaves the device.
	const bundle = useMemo(
		() => (includeDebug && captureDebugBundle !== undefined ? captureDebugBundle() : null),
		[includeDebug, captureDebugBundle]
	);
	const health = useMemo(
		() => (includeHealth && captureHealth !== undefined ? captureHealth() : null),
		[includeHealth, captureHealth]
	);

	const chooseType = useCallback(
		(next: FeedbackType) => {
			// Diagnostic context is what turns "it's broken" into something actionable,
			// so a bug report opts into both by default and everything else opts in by
			// hand. They are separate switches because they answer different questions:
			// the health check is what the plugin thinks is wrong, the logs are the raw
			// evidence, and a user who will share one may not want to share the other.
			patch({ type: next, includeHealth: next === "bug", includeDebug: next === "bug" });
		},
		[patch]
	);

	const attach = useCallback(
		async (files: readonly File[]) => {
			if (files.length === 0) return;
			const read = await Promise.all(files.map(readImage));

			// Accept greedily and report the first rejection: dropping three images
			// on a modal that has room for one should still keep that one.
			let next: AttachedScreenshot[] = screenshots;
			let rejected: string | null = null;
			for (const candidate of read) {
				const result = acceptScreenshot(next, candidate);
				if (result.ok) next = result.screenshots;
				else rejected ??= result.message;
			}
			setScreenshots(next);
			setAttachError(rejected);
		},
		[screenshots, setAttachError, setScreenshots]
	);

	const handleFileInput = useCallback(
		(event: ChangeEvent<HTMLInputElement>) => {
			void attach(Array.from(event.target.files ?? []));
			// Let the same file be picked again after a removal.
			event.target.value = "";
		},
		[attach]
	);

	const handlePaste = useCallback(
		(event: ClipboardEvent<HTMLDivElement>) => {
			const files = Array.from(event.clipboardData.files);
			if (files.length === 0) return;
			event.preventDefault();
			void attach(files);
		},
		[attach]
	);

	const removeScreenshot = useCallback(
		(id: string) => {
			setScreenshots((current) => current.filter((shot) => shot.id !== id));
			// Removing the image being previewed would leave the lightbox showing
			// something that is no longer attached.
			setPreview((current) => (current?.id === id ? null : current));
			setAttachError(null);
		},
		[setAttachError, setScreenshots]
	);

	const closePreview = useCallback(() => setPreview(null), []);

	const handleSubmit = useCallback(async () => {
		if (text.trim() === "" || emailInvalid || inFlightRef.current) return;
		inFlightRef.current = true;
		setPhase("sending");
		setError(null);

		// A hidden field is never sent, even if it still holds what was typed
		// before the license box was ticked.
		const submission = buildFeedbackSubmission({
			type,
			text,
			...(health !== null ? { health } : {}),
			...(bundle !== null ? { debugBundle: bundle } : {}),
			screenshots,
			fullDetail,
			...(attachesLicense ? {} : { email }),
		});
		const result = await submit(submission, attachesLicense);

		inFlightRef.current = false;
		if (result.ok) {
			// It has been sent — there is nothing left to keep for the user, so the
			// shell must not preserve it on the way out.
			finish();
			setSentChannel(
				attachesLicense
					? { via: "license" }
					: submission.email !== undefined
						? { via: "email", address: submission.email }
						: { via: "none" }
			);
			setPhase("sent");
			return;
		}
		// Text and attachments stay in state on purpose — a failed send must cost
		// the user nothing, so "Try again" resubmits exactly what they assembled.
		setPhase("form");
		setError(result.message);
	}, [attachesLicense, bundle, email, emailInvalid, finish, fullDetail, health, screenshots, submit, text, type]);
	const handleModEnter = useModEnterToSubmit(() => void handleSubmit());

	if (phase === "sent") {
		return (
			<div data-testid={tid("modal")}>
				<div className={cls("thanks")} data-testid={tid("thanks")}>
					<div className={cls("thanks-title")}>Thank you</div>
					<div className={cls("thanks-body")} data-testid={tid("thanks-body")}>
						{thanksBody(sentChannel)}
					</div>
					<Button variant="primary" onClick={onClose} testId={tid("close")}>
						Close
					</Button>
				</div>
			</div>
		);
	}

	return (
		<div data-testid={tid("modal")} onPaste={handlePaste} onKeyDown={handleModEnter}>
			<p className={cls("intro")} data-testid={tid("intro")}>
				{TYPE_INTROS[type]}
			</p>

			<div role="radiogroup" aria-label="What kind of feedback" className={cls("types")} data-testid={tid("types")}>
				{FEEDBACK_TYPES.map((value) => (
					<button
						key={value}
						type="button"
						role="radio"
						aria-checked={type === value}
						className={cx(cls("type"), type === value && cls("type-active"))}
						onClick={() => chooseType(value)}
						data-testid={tid(`type-${value}`)}
					>
						{TYPE_LABELS[value]}
					</button>
				))}
			</div>

			<textarea
				ref={textRef}
				className={cls("text")}
				aria-label="Description"
				placeholder={TYPE_PLACEHOLDERS[type]}
				value={text}
				onChange={(event) => setText(event.target.value)}
				data-testid={tid("text")}
			/>

			{captureHealth !== undefined && (
				<label className={cls("option")}>
					<input
						type="checkbox"
						checked={includeHealth}
						onChange={(event) => setIncludeHealth(event.target.checked)}
						data-testid={tid("include-health")}
					/>
					<span>
						Include a health check — what the Doctor reports about this install right now: whether indexing, settings
						and your license are healthy, one line each.
					</span>
				</label>
			)}

			{captureDebugBundle !== undefined && (
				<label className={cls("option")}>
					<input
						type="checkbox"
						checked={includeDebug}
						onChange={(event) => setIncludeDebug(event.target.checked)}
						data-testid={tid("include-debug")}
					/>
					<span>
						Include recent logs — the warnings and errors on record, and the last few minutes of activity. This is the
						evidence behind the health check.
					</span>
				</label>
			)}

			{licenseAttributionAvailable && (
				<label className={cls("option")}>
					<input
						type="checkbox"
						checked={includeLicenseKey}
						onChange={(event) => setIncludeLicenseKey(event.target.checked)}
						data-testid={tid("include-license")}
					/>
					<span>Include my license key so this report can be linked to my Pro account</span>
				</label>
			)}

			{!attachesLicense && (
				<label className={cls("email")}>
					<span className={cls("email-label")}>
						Email (optional) — leave it if you'd like a reply, or don't mind a follow-up question.
					</span>
					<input
						type="email"
						autoComplete="email"
						placeholder="you@example.com"
						maxLength={FEEDBACK_MAX_EMAIL_CHARS}
						value={email}
						aria-invalid={emailInvalid}
						onChange={(event) => setEmail(event.target.value)}
						onFocus={() => setEditingEmail(true)}
						onBlur={() => setEditingEmail(false)}
						data-testid={tid("email")}
					/>
				</label>
			)}

			{emailInvalid && !editingEmail && (
				<p className={cls("error")} role="alert" data-testid={tid("email-error")}>
					{"That doesn't look like an email address — fix it, or clear it to send without one."}
				</p>
			)}

			{(bundle !== null || health !== null) && (
				<details data-testid={tid("bundle-details")}>
					<summary className={cls("disclosure")}>Review exactly what will be attached</summary>
					<pre className={cls("bundle-preview")} data-testid={tid("bundle-preview")}>
						{serializeForExport(
							{ ...(health !== null ? { health } : {}), ...(bundle !== null ? { debugBundle: bundle } : {}) },
							{ fullDetail }
						)}
					</pre>
				</details>
			)}

			{screenshots.length > 0 && (
				<div className={cls("attachments")} data-testid={tid("attachments")}>
					{screenshots.map((shot, index) => (
						<div key={shot.id} className={cls("thumb")} data-testid={tid(`thumb-${index}`)}>
							<button
								type="button"
								className={cls("thumb-open")}
								aria-label={`Preview ${shot.name}`}
								onClick={() => setPreview(shot)}
								data-testid={tid(`thumb-open-${index}`)}
							>
								<img src={dataUrlOf(shot)} alt={shot.name} />
							</button>
							<button
								type="button"
								className={cls("thumb-remove")}
								aria-label={`Remove ${shot.name}`}
								onClick={() => removeScreenshot(shot.id)}
								data-testid={tid(`thumb-remove-${index}`)}
							>
								✕
							</button>
						</div>
					))}
				</div>
			)}

			<div className={cls("attach-row")}>
				<Button onClick={() => fileInputRef.current?.click()} testId={tid("attach")}>
					Add screenshot
				</Button>
				<span
					className={cls("attach-hint")}
				>{`or paste an image from your clipboard — up to ${FEEDBACK_MAX_SCREENSHOTS}`}</span>
				<input
					ref={fileInputRef}
					type="file"
					accept="image/*"
					multiple
					aria-label="Add screenshot"
					className={cls("attach-input")}
					onChange={handleFileInput}
					data-testid={tid("attach-input")}
				/>
			</div>

			{attachError !== null && (
				<p className={cls("error")} role="alert" data-testid={tid("attach-error")}>
					{attachError}
				</p>
			)}

			{privacyUrl !== undefined && (
				<PrivacyDisclaimer
					docsUrl={privacyUrl}
					variant="inline"
					// The switch only makes sense next to something that is actually
					// attached — with both off there is nothing to detail.
					{...(bundle !== null || health !== null ? { fullDetail, onFullDetailChange: setFullDetail } : {})}
					testId={tid("privacy")}
				/>
			)}

			{error !== null && (
				<p className={cls("error")} role="alert" data-testid={tid("error")}>
					{error}
				</p>
			)}

			{preview !== null && <ImageLightbox src={dataUrlOf(preview)} label={preview.name} onClose={closePreview} />}

			<div className={cls("actions")}>
				{/* Not "Cancel": this keeps the report, exactly like Escape and the X. */}
				<Button onClick={onClose} testId={tid("cancel")}>
					Close
				</Button>
				<Button
					variant="primary"
					disabled={text.trim() === "" || emailInvalid || phase === "sending"}
					onClick={() => void handleSubmit()}
					testId={tid("submit")}
				>
					{phase === "sending" ? "Sending…" : error !== null ? "Try again" : "Submit"}
				</Button>
			</div>
		</div>
	);
});

/** A pristine report. Also what Clear resets to. */
export function blankFeedbackForm(licenseAttributionAvailable = false): FeedbackFormState {
	return {
		type: "bug",
		text: "",
		includeHealth: true,
		includeDebug: true,
		includeLicenseKey: licenseAttributionAvailable,
		email: "",
		fullDetail: false,
		screenshots: [],
		attachError: null,
	};
}

/** A report with nothing in it is nothing to come back to. */
export function isFeedbackFormEmpty(state: FeedbackFormState): boolean {
	return state.text.trim() === "" && state.screenshots.length === 0;
}

export interface FeedbackWindowActionsProps {
	form: PreservedFormApi<FeedbackFormState>;
	/** Puts the report away and starts the screenshot flow. Omitted where capture is unavailable. */
	onCapture: (state: FeedbackFormState) => void;
}

/**
 * The camera, rendered by the shell into the modal's title row beside Clear and
 * the close button. It also registers the report as the one on screen, so a
 * capture command drives *this* form's put-it-away-then-capture path instead of
 * photographing it.
 */
export const FeedbackWindowActions = memo(function FeedbackWindowActions({
	form,
	onCapture,
}: FeedbackWindowActionsProps) {
	// Styled as one of the shell's window controls, named as the feedback form's.
	const { cls } = useScoped("preserved-form");
	const { tid } = useScoped("feedback");
	const { state, finish, close } = form;

	// Closes *this* modal rather than leaving it to a handle the host took when it
	// opened one: a restored report is re-opened by the shell, so any handle the
	// host still holds points at the modal that was already closed — and the
	// report would sit there in the middle of its own screenshot.
	const startCapture = useCallback(() => {
		finish();
		close();
		onCapture(state);
	}, [close, finish, onCapture, state]);

	useEffect(() => registerActiveFeedbackReport({ requestCapture: startCapture }), [startCapture]);

	return (
		<button
			type="button"
			className={cls("window-action")}
			aria-label="Take a screenshot"
			title="Take a screenshot (puts this form away so it stays out of the picture)"
			onClick={startCapture}
			data-testid={tid("screenshot")}
		>
			<ObsidianIcon icon="camera" />
		</button>
	);
});
