import { requireEdits } from "@real1ty/obsidian-plugins";
import { ModalForm, openReactModal, SchemaForm, useZodForm } from "@real1ty/obsidian-plugins-react";
import { Notice, type App } from "obsidian";
import { useCallback } from "react";
import { z } from "zod";

import {
	ICSSubscriptionEditFormShape,
	type ICSSubscriptionEditFormValues,
} from "../../../components/settings/integration-shared";
import { cls, tid } from "../../../constants";
import type { PrismaCalendarSettingsStore } from "../../../types";
import type { ICSSubscription } from "../../../types/integrations";
import { filterPresetFieldOverride, useCalendarFilterPresets } from "../filter-preset-field";

const ICSEditSchema = z.object(ICSSubscriptionEditFormShape);

interface ICSEditFormProps {
	settingsStore: PrismaCalendarSettingsStore;
	subscription: ICSSubscription;
	onSubmit: () => void;
	onCancel: () => void;
}

export function editedICSSubscription(
	subscription: ICSSubscription,
	values: ICSSubscriptionEditFormValues
): ICSSubscription {
	return {
		...subscription,
		name: values.name,
		enabled: values.enabled,
		syncIntervalMinutes: values.syncIntervalMinutes,
		timezone: values.timezone,
		icon: values.icon || undefined,
		filterExpression: values.filterExpression.trim(),
	};
}

function ICSEditForm({ settingsStore, subscription, onSubmit, onCancel }: ICSEditFormProps) {
	const form = useZodForm({
		schema: ICSEditSchema,
		defaultValues: {
			name: subscription.name,
			enabled: subscription.enabled,
			syncIntervalMinutes: subscription.syncIntervalMinutes,
			timezone: subscription.timezone,
			icon: subscription.icon ?? "",
			filterPreset: "",
			filterExpression: subscription.filterExpression,
		},
	});
	const filterPresets = useCalendarFilterPresets(settingsStore, subscription.calendarId);

	const handleSubmit = useCallback(() => {
		void form.handleSubmit(async (values: ICSSubscriptionEditFormValues) => {
			if (!requireEdits(subscription, editedICSSubscription(subscription, values))) {
				onSubmit();
				return;
			}
			await settingsStore.updateSettings((s) => ({
				...s,
				icsSubscriptions: {
					...s.icsSubscriptions,
					subscriptions: s.icsSubscriptions.subscriptions.map((sub) =>
						sub.id === subscription.id ? editedICSSubscription(sub, values) : sub
					),
				},
			}));

			new Notice(`Updated subscription: ${values.name}`);
			onSubmit();
		})();
	}, [form, subscription, settingsStore, onSubmit]);

	return (
		<ModalForm onSubmit={handleSubmit} onCancel={onCancel}>
			<SchemaForm
				form={form}
				schema={ICSEditSchema}
				fieldOverrides={{
					filterPreset: filterPresetFieldOverride(filterPresets, tid("ics-edit-control-filterPreset")),
				}}
				testIdPrefix={tid("ics-edit-")}
			/>
		</ModalForm>
	);
}

export function openICSEditModal(
	app: App,
	settingsStore: PrismaCalendarSettingsStore,
	subscription: ICSSubscription
): Promise<void> {
	return openReactModal<undefined>({
		app,
		title: `Edit: ${subscription.name}`,
		cls: cls("caldav-modal"),
		testId: tid("modal-ics-edit"),
		render: (submit, cancel) => (
			<ICSEditForm
				settingsStore={settingsStore}
				subscription={subscription}
				onSubmit={() => submit(undefined)}
				onCancel={cancel}
			/>
		),
	}).then(() => undefined);
}
