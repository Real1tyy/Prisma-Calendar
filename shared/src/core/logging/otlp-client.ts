import { requestUrlTransport, type HttpTransport } from "../../billing-api/transport";
import { describeError } from "../../utils/errors";
import type {
	OtlpClientOptions,
	OtlpEndpointPath,
	OtlpPayload,
	OtlpRuntimeConfig,
	OtlpSendResult,
	OtlpStaticIdentity,
	OtlpTestResult,
} from "./otlp-contracts";
import { parseOtlpHeaders, validateOtlpEndpoint } from "./otlp-endpoint";
import {
	buildOtlpResourceIdentity,
	buildOtlpTestProbe,
	parseRetryAfterMs,
	resolveOtlpSecret,
	sanitizeOtlpErrorText,
} from "./otlp-utils";

/**
 * Statuses that keep the batch queued for retry. 401 and 403 mean a wrong key,
 * not a bad batch: dropping on them would silently empty the queue.
 */
const RETRYABLE_STATUSES = new Set([401, 403, 429, 502, 503, 504]);
const MAX_ERROR_BODY_CHARS = 140;

/**
 * Stateless OTLP/HTTP JSON client over Obsidian `requestUrl` (or injected `HttpTransport`).
 * Handles header construction, secret substitution/redaction, retry classification, and
 * connection probing cleanly apart from queueing and timer state.
 */
export class OtlpClient {
	private readonly identity: OtlpStaticIdentity;
	private readonly getSecret: (secretName: string) => string;
	private readonly now: () => number;
	private readonly transport: HttpTransport;

	constructor(options: OtlpClientOptions) {
		this.identity = options.identity;
		this.getSecret = options.getSecret;
		this.now = options.now;
		this.transport = options.transport ?? requestUrlTransport;
	}

	/** Posts an encoded OTLP JSON payload to `baseUrl + path` and classifies the response. */
	async post(
		baseUrl: string,
		path: OtlpEndpointPath,
		payload: OtlpPayload,
		cfg: Pick<OtlpRuntimeConfig, "headers" | "secretName">
	): Promise<OtlpSendResult> {
		const secret = resolveOtlpSecret(this.getSecret, cfg.secretName);
		const headers = {
			"Content-Type": "application/json",
			...parseOtlpHeaders(cfg.headers, secret),
		};

		try {
			const response = await this.transport({
				url: `${baseUrl}${path}`,
				method: "POST",
				headers,
				body: JSON.stringify(payload),
			});

			if (response.status >= 200 && response.status < 300) {
				return { outcome: "ok", status: response.status };
			}

			if (RETRYABLE_STATUSES.has(response.status)) {
				return {
					outcome: "retry",
					status: response.status,
					reason: `HTTP ${response.status}`,
					retryAfterMs: parseRetryAfterMs(response.headers),
				};
			}

			const detail = response.body ? sanitizeOtlpErrorText(response.body.slice(0, MAX_ERROR_BODY_CHARS), secret) : "";
			return {
				outcome: "drop",
				status: response.status,
				reason: `Dropped batch after HTTP ${response.status}`,
				...(detail ? { detail } : {}),
			};
		} catch (error) {
			return {
				outcome: "retry",
				reason: sanitizeOtlpErrorText(describeError(error), secret),
				retryAfterMs: null,
			};
		}
	}

	/** Validates the endpoint and sends a single probe log or span without mutating queues. */
	async testConnection(cfg: OtlpRuntimeConfig): Promise<OtlpTestResult> {
		const validation = validateOtlpEndpoint(cfg.endpoint);
		if (!validation.valid) {
			return { ok: false, message: validation.reason };
		}

		const identity = buildOtlpResourceIdentity(this.identity, cfg);
		const probe = buildOtlpTestProbe(cfg.include, identity, this.now());
		const result = await this.post(validation.baseUrl, probe.path, probe.payload, cfg);

		if (result.outcome === "ok") {
			return {
				ok: true,
				...(result.status !== undefined ? { status: result.status } : {}),
				message: `Connected — test ${probe.kindLabel} accepted (HTTP ${result.status ?? 200}).`,
			};
		}

		if (result.status !== undefined) {
			const suffix = result.detail ? `: ${result.detail}` : "";
			return {
				ok: false,
				status: result.status,
				message: `Collector returned HTTP ${result.status}${suffix}`,
			};
		}

		return {
			ok: false,
			message: `Connection failed: ${result.reason ?? "Unknown error"}`,
		};
	}
}
