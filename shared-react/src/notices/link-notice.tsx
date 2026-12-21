import type { NoticeAction, NoticeLink } from "@real1ty/obsidian-plugins";
import { memo } from "react";

import { useScopedStyles } from "../hooks/styles/use-styles";
import { ObsidianIcon } from "../primitives/atoms/obsidian-icon";
import { OutboundLink } from "../primitives/atoms/outbound-link";
import { buildLinkNoticeStyles } from "./link-notice.styles";

export interface LinkNoticeProps {
	message: string;
	links?: readonly NoticeLink[] | undefined;
	actions?: readonly NoticeAction[] | undefined;
}

function labelSlug(label: string): string {
	return label
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

/**
 * Body of a notice that ends in in-app actions and/or outbound links. Renders
 * each link as its label only — the href (UTM params and all) is never shown
 * as text, because a raw tracking URL in a toast is unreadable and, since a
 * notice is not selectable, not even copyable.
 */
export const LinkNotice = memo(function LinkNotice({ message, links, actions }: LinkNoticeProps) {
	const { cls, tid } = useScopedStyles("link-notice", buildLinkNoticeStyles);
	const hasActions = actions !== undefined && actions.length > 0;
	const hasLinks = links !== undefined && links.length > 0;

	return (
		<div className={cls()} data-testid={tid()}>
			<div className={cls("message")}>{message}</div>
			{(hasActions || hasLinks) && (
				<div className={cls("actions")}>
					{/* No stopPropagation: the click bubbling on to the notice is what
					    dismisses it, which is exactly what following an action should do. */}
					{actions?.map((action) => (
						<button
							key={action.label}
							type="button"
							className={action.icon ? `${cls("action")} ${cls("action-icon")}` : cls("action")}
							data-testid={tid("action", labelSlug(action.label))}
							aria-label={action.label}
							title={action.label}
							onClick={action.run}
						>
							{action.icon ? <ObsidianIcon icon={action.icon} /> : action.label}
						</button>
					))}
					{links?.map((link) => (
						<OutboundLink
							key={link.href}
							href={link.href}
							className={cls("link")}
							testId={tid("link", labelSlug(link.label))}
						>
							{link.label}
						</OutboundLink>
					))}
				</div>
			)}
		</div>
	);
});
