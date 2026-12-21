import { z } from "zod";

import { stripTrailingChars } from "../../utils/string/string";

export type OtlpEndpointValidation = { valid: true; baseUrl: string } | { valid: false; reason: string };

/**
 * Matched against `URL.hostname`, which is already canonical: lower case, IPv4
 * as four decimal octets, IPv6 compressed and in brackets. A host whose last
 * label is a number is always an IPv4 address, so `10.example.com` cannot pass.
 */
const PRIVATE_HOSTS: readonly RegExp[] = [
	/^(?:.+\.)?localhost\.?$/,
	/\.local\.?$/,
	/^127(?:\.\d+){3}$/, // Loopback
	/^10(?:\.\d+){3}$/, // RFC 1918
	/^172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}$/, // RFC 1918
	/^192\.168(?:\.\d+){2}$/, // RFC 1918
	/^169\.254(?:\.\d+){2}$/, // Link-local
	/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d+){2}$/, // CGNAT / Tailscale 100.64.0.0/10
	/^\[::1\]$/, // Loopback
	/^\[f[cd][0-9a-f]{2}:/, // Unique local fc00::/7
	/^\[fe[89ab][0-9a-f]:/, // Link-local fe80::/10
];

/**
 * Plain `http://` is permitted only on this machine and private networks, so
 * credentials and vault metadata never cross the public internet unencrypted.
 */
const OtlpEndpointSchema = z
	.string()
	.trim()
	.min(1, "Enter an OTLP endpoint URL.")
	.pipe(
		z.url({
			protocol: /^https?$/,
			error: "Enter a valid https:// OTLP endpoint URL (http:// works for localhost and private network addresses).",
		})
	)
	.transform((value) => new URL(value))
	.refine((url) => !url.username && !url.password, {
		error: "Store credentials in SecretStorage or headers, never inside the endpoint URL.",
		abort: true,
	})
	.refine((url) => url.protocol === "https:" || PRIVATE_HOSTS.some((host) => host.test(url.hostname)), {
		error:
			"Plain http:// is only allowed for localhost or private network addresses. Use https:// for remote endpoints.",
	})
	.transform((url) => `${url.origin}${stripTrailingChars(url.pathname, "/")}`);

export function validateOtlpEndpoint(rawUrl: string): OtlpEndpointValidation {
	const result = OtlpEndpointSchema.safeParse(rawUrl);
	return result.success
		? { valid: true, baseUrl: result.data }
		: { valid: false, reason: result.error.issues[0].message };
}

const SECRET_PLACEHOLDER = /\$\{secret\}|\{\{secret\}\}/;
const EVERY_SECRET_PLACEHOLDER = new RegExp(SECRET_PLACEHOLDER, "g");
const HAS_CONTROL_CHARS = /[\r\n\0]/;

function splitPair(text: string, separator: string): Array<[name: string, value: string]> {
	const at = text.indexOf(separator);
	const name = text.slice(0, Math.max(at, 0)).trim();
	return name ? [[name, text.slice(at + 1).trim()]] : [];
}

function splitHeaderLine(line: string): Array<[name: string, value: string]> {
	const header = splitPair(line, ":");
	return header.length > 0 ? header : line.split(",").flatMap((pair) => splitPair(pair, "="));
}

/**
 * Parses `Name: value` lines (or `k=v,k2=v2` pairs) and injects the SecretStorage
 * credential either via `${secret}`/`{{secret}}` placeholders or as the default
 * `Authorization` header when no custom Authorization header is already set.
 */
export function parseOtlpHeaders(rawHeaders: string, secret = ""): Record<string, string> {
	const key = secret.trim();
	const pairs = rawHeaders.split(/\r?\n/).flatMap(splitHeaderLine);
	const headers = Object.fromEntries(
		pairs
			.filter(([, value]) => key !== "" || !SECRET_PLACEHOLDER.test(value))
			// A function, so `$&` or `$$` inside the key is not read as a replacement pattern.
			.map(([name, value]) => [name, value.replace(EVERY_SECRET_PLACEHOLDER, () => key)] as const)
			.filter((header) => !header.some((part) => HAS_CONTROL_CHARS.test(part)))
	);

	const keyIsPlaced =
		pairs.some(([, value]) => SECRET_PLACEHOLDER.test(value)) ||
		Object.keys(headers).some((name) => name.toLowerCase() === "authorization");
	return key === "" || keyIsPlaced ? headers : { ...headers, Authorization: key };
}
