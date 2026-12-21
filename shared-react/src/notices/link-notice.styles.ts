export function buildLinkNoticeStyles(p: string): string {
	return `
.${p}link-notice { display: flex; flex-direction: column; gap: 8px; }
.${p}link-notice-message { white-space: pre-wrap; }
.${p}link-notice-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; }
.${p}link-notice-link,
.${p}link-notice-action {
	color: var(--text-accent); font-weight: 600; text-decoration: none; cursor: pointer;
}
.${p}link-notice-action {
	display: inline-flex; align-items: center; justify-content: center;
	background: none; border: none; box-shadow: none; padding: 0; height: auto; font-size: inherit;
}
.${p}link-notice-action-icon {
	padding: 4px; border-radius: var(--radius-s); line-height: 0;
}
.${p}link-notice-action-icon svg { width: 16px; height: 16px; }
.${p}link-notice-link:hover,
.${p}link-notice-action:hover { color: var(--text-accent-hover); text-decoration: underline; }
.${p}link-notice-action-icon:hover { background: var(--background-modifier-hover); text-decoration: none; }
`;
}
