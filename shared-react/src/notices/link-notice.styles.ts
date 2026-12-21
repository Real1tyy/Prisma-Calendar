export function buildLinkNoticeStyles(p: string): string {
	return `
.${p}link-notice { display: flex; flex-direction: column; gap: 8px; }
.${p}link-notice-message { white-space: pre-wrap; }
.${p}link-notice-actions { display: flex; flex-wrap: wrap; gap: 14px; }
.${p}link-notice-link,
.${p}link-notice-action {
	color: var(--text-accent); font-weight: 600; text-decoration: none; cursor: pointer;
}
.${p}link-notice-action {
	background: none; border: none; box-shadow: none; padding: 0; height: auto; font-size: inherit;
}
.${p}link-notice-link:hover,
.${p}link-notice-action:hover { color: var(--text-accent-hover); text-decoration: underline; }
`;
}
