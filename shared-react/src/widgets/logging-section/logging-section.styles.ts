export function buildLoggingSectionStyles(p: string): string {
	return `
.${p}logging-section-otlp-notice {
	margin: 4px 0 8px;
	padding: 6px 10px;
	border-radius: var(--radius-s);
	font-size: var(--font-ui-small);
	line-height: 1.4;
}
.${p}logging-section-otlp-notice-error {
	background: color-mix(in srgb, var(--text-error) 12%, transparent);
	color: var(--text-error);
	border-left: 3px solid var(--text-error);
}
.${p}logging-section-otlp-notice-ok {
	background: color-mix(in srgb, var(--text-success) 12%, transparent);
	color: var(--text-success);
	border-left: 3px solid var(--text-success);
}
.${p}logging-section-otlp-status {
	color: var(--text-muted);
	font-size: var(--font-ui-small);
	margin: 4px 0 8px;
}
`;
}
