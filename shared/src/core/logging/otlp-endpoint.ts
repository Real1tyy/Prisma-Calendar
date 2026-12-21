export type OtlpEndpointValidation = { valid: true; baseUrl: string } | { valid: false; reason: string };

function stripTrailingSlashes(value: string): string {
	let end = value.length;
	while (end > 0 && value[end - 1] === "/") end--;
	return end === value.length ? value : value.slice(0, end);
}

function parseIpv4(host: string): [number, number, number, number] | null {
	const parts = host.split(".");
	if (parts.length !== 4) return null;
	const octets: number[] = [];
	for (const part of parts) {
		if (!/^\d{1,3}$/.test(part)) return null;
		const value = Number(part);
		if (value < 0 || value > 255) return null;
		octets.push(value);
	}
	return octets as [number, number, number, number];
}

function isPrivateIpv4([a, b]: [number, number, number, number]): boolean {
	if (a === 127) return true; // Loopback 127.0.0.0/8
	if (a === 10) return true; // RFC 1918 10.0.0.0/8
	if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918 172.16.0.0/12
	if (a === 192 && b === 168) return true; // RFC 1918 192.168.0.0/16
	if (a === 169 && b === 254) return true; // Link-local 169.254.0.0/16
	if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale 100.64.0.0/10
	return false;
}

function isPrivateIpv6(host: string): boolean {
	if (host === "::1" || host === "0:0:0:0:0:0:0:1") return true;
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(host);
	if (mapped?.[1]) {
		const ipv4 = parseIpv4(mapped[1]);
		return ipv4 !== null && isPrivateIpv4(ipv4);
	}
	const firstSegment = host.split(":")[0];
	if (!firstSegment || !/^[0-9a-f]{1,4}$/.test(firstSegment)) return false;
	const firstHextet = Number.parseInt(firstSegment, 16);
	// Unique local (fc00::/7) and link-local (fe80::/10)
	return (firstHextet & 0xfe00) === 0xfc00 || (firstHextet & 0xffc0) === 0xfe80;
}

/**
 * Plain `http://` is permitted only on loopback, local `.localhost`/`.local`
 * names, and RFC 1918 / link-local / CGNAT / IPv6 ULA addresses so credentials
 * and vault metadata never travel unencrypted over the public internet.
 */
export function isLocalOrPrivateHost(hostname: string): boolean {
	const normalized = hostname
		.replace(/^\[|\]$/g, "")
		.toLowerCase()
		.replace(/\.+$/, "");
	if (!normalized) return false;
	if (normalized === "localhost" || normalized.endsWith(".localhost") || normalized.endsWith(".local")) {
		return true;
	}
	const ipv4 = parseIpv4(normalized);
	if (ipv4 !== null) return isPrivateIpv4(ipv4);
	return normalized.includes(":") && isPrivateIpv6(normalized);
}

export function validateOtlpEndpoint(rawUrl: string): OtlpEndpointValidation {
	const trimmed = rawUrl.trim();
	if (!trimmed) {
		return { valid: false, reason: "Enter an OTLP endpoint URL." };
	}

	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return { valid: false, reason: "Enter a valid http(s) OTLP endpoint URL." };
	}

	if (parsed.username || parsed.password) {
		return { valid: false, reason: "Store credentials in SecretStorage or headers, never inside the endpoint URL." };
	}

	if (parsed.protocol === "https:") {
		const path = stripTrailingSlashes(parsed.pathname);
		return { valid: true, baseUrl: `${parsed.origin}${path}` };
	}

	if (parsed.protocol === "http:") {
		if (!isLocalOrPrivateHost(parsed.hostname)) {
			return {
				valid: false,
				reason:
					"Plain http:// is only allowed for localhost or private network addresses. Use https:// for remote endpoints.",
			};
		}
		const path = stripTrailingSlashes(parsed.pathname);
		return { valid: true, baseUrl: `${parsed.origin}${path}` };
	}

	return {
		valid: false,
		reason: "OTLP endpoint must use https:// (or http:// for localhost and private network addresses).",
	};
}

const SECRET_PLACEHOLDER = /\$\{secret\}|\{\{secret\}\}/g;
const HAS_CONTROL_CHARS = /[\r\n\0]/;

function applySecretPlaceholder(rawValue: string, secret: string | undefined): string | null {
	if (!SECRET_PLACEHOLDER.test(rawValue)) return rawValue;
	SECRET_PLACEHOLDER.lastIndex = 0;
	if (!secret) return null;
	// A function, so `$&` or `$$` inside the key is not read as a replacement pattern.
	return rawValue.replace(SECRET_PLACEHOLDER, () => secret);
}

/**
 * Parses `Name: value` lines (or `k=v,k2=v2` pairs) and injects the SecretStorage
 * credential either via `${secret}`/`{{secret}}` placeholders or as the default
 * `Authorization` header when no custom Authorization header is already set.
 */
export function parseOtlpHeaders(rawHeaders: string, secret?: string): Record<string, string> {
	const headers: Record<string, string> = {};
	const trimmedSecret = secret?.trim() || undefined;
	const state = { usedPlaceholder: false, hasAuthorization: false };

	const recordHeader = (rawKey: string, rawVal: string) => {
		const key = rawKey.trim();
		if (!key || HAS_CONTROL_CHARS.test(key)) return;
		if (SECRET_PLACEHOLDER.test(rawVal)) {
			SECRET_PLACEHOLDER.lastIndex = 0;
			state.usedPlaceholder = true;
		}
		const resolved = applySecretPlaceholder(rawVal.trim(), trimmedSecret);
		if (resolved === null || HAS_CONTROL_CHARS.test(resolved)) return;
		headers[key] = resolved;
		if (key.toLowerCase() === "authorization") state.hasAuthorization = true;
	};

	for (const rawLine of rawHeaders.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line) continue;
		const colonIdx = line.indexOf(":");
		if (colonIdx > 0) {
			recordHeader(line.slice(0, colonIdx), line.slice(colonIdx + 1));
			continue;
		}
		for (const pair of line.split(",")) {
			const eqIdx = pair.indexOf("=");
			if (eqIdx <= 0) continue;
			recordHeader(pair.slice(0, eqIdx), pair.slice(eqIdx + 1));
		}
	}

	if (trimmedSecret && !state.usedPlaceholder && !state.hasAuthorization) {
		headers["Authorization"] = trimmedSecret;
	}

	return headers;
}
