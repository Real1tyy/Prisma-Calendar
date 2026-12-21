import {
	ensureISOSuffix,
	frontmatterOwnedChanges,
	toSafeString,
	type FrontmatterPatch,
} from "@real1ty/obsidian-plugins";

import type { Frontmatter } from "../../types";
import { autoAssignCategories } from "../../utils/events/matching";
import { setEventBasics, setUntrackedEventBasics } from "../../utils/frontmatter/basics";
import { allDaySpanOf, allDayStartProp, isAllDayFrontmatter } from "../../utils/frontmatter/predicates";
import { assignListToFrontmatter, parseCustomDoneProperty } from "../../utils/frontmatter/props";
import type { CalendarBundle } from "../calendar-bundle";
import type { PrismaEditEventInput, PrismaEventInput } from "./types";

function applyMetadataFields(
	frontmatter: Frontmatter,
	settings: CalendarBundle["settingsStore"]["currentSettings"],
	bundle: CalendarBundle,
	input: PrismaEventInput
): void {
	if (input.categories !== undefined && settings.categoryProp) {
		assignListToFrontmatter(frontmatter, settings.categoryProp, input.categories);
	} else if (input.title !== undefined && settings.categoryProp && !input.categories) {
		const availableCategories = bundle.categoryTracker.getCategories();
		const autoAssigned = autoAssignCategories(input.title, settings, availableCategories, bundle.plugin.isProEnabled);
		if (autoAssigned.length > 0) {
			assignListToFrontmatter(frontmatter, settings.categoryProp, autoAssigned);
		}
	}

	if (input.location !== undefined && settings.locationProp) {
		if (input.location.trim()) {
			frontmatter[settings.locationProp] = input.location.trim();
		} else {
			Reflect.deleteProperty(frontmatter, settings.locationProp);
		}
	}

	if (input.participants !== undefined && settings.participantsProp) {
		assignListToFrontmatter(frontmatter, settings.participantsProp, input.participants);
	}

	if (input.skip !== undefined && settings.skipProp) {
		if (input.skip) {
			frontmatter[settings.skipProp] = true;
		} else {
			Reflect.deleteProperty(frontmatter, settings.skipProp);
		}
	}

	if (input.markAsDone !== undefined && settings.statusProperty) {
		const customDoneProp = parseCustomDoneProperty(settings.customDoneProperty);
		const customUndoneProp = parseCustomDoneProperty(settings.customUndoneProperty);
		if (customDoneProp) {
			if (input.markAsDone) {
				frontmatter[customDoneProp.key] = customDoneProp.value;
			} else if (customUndoneProp) {
				frontmatter[customUndoneProp.key] = customUndoneProp.value;
			} else {
				Reflect.deleteProperty(frontmatter, customDoneProp.key);
			}
		} else {
			frontmatter[settings.statusProperty] = input.markAsDone ? settings.doneValue : settings.notDoneValue;
		}
	}
}

export function buildFrontmatterFromInput(bundle: CalendarBundle, input: PrismaEventInput): Frontmatter {
	const settings = bundle.settingsStore.currentSettings;
	const frontmatter: Frontmatter = {
		...(input.frontmatter ?? {}),
	};

	if (input.start) {
		const allDay = input.allDay === true;
		const normalizedStart = ensureISOSuffix(input.start);
		const end = input.end ? ensureISOSuffix(input.end) : undefined;
		setEventBasics(frontmatter, settings, {
			title: input.title,
			start: normalizedStart,
			end,
			allDay,
		});
	} else {
		setUntrackedEventBasics(frontmatter, settings);
	}

	applyMetadataFields(frontmatter, settings, bundle, input);

	return frontmatter;
}

export function patchEditFrontmatter(
	frontmatter: Frontmatter,
	settings: CalendarBundle["settingsStore"]["currentSettings"],
	bundle: CalendarBundle,
	input: PrismaEditEventInput
): void {
	const allDay = input.allDay ?? isAllDayFrontmatter(frontmatter, settings);
	if (allDay && (input.start !== undefined || input.end !== undefined || input.allDay !== undefined)) {
		setEventBasics(frontmatter, settings, {
			start: input.start ?? toSafeString(frontmatter[allDayStartProp(frontmatter, settings)]) ?? "",
			end: input.end ?? toSafeString(frontmatter[settings.endDayProp]) ?? allDaySpanOf(frontmatter, settings)?.end,
			allDay: true,
		});
	} else if (!allDay) {
		if (input.start !== undefined) {
			frontmatter[settings.startDateProp] = ensureISOSuffix(input.start);
			Reflect.deleteProperty(frontmatter, settings.startDayProp);
		}
		if (input.end !== undefined) frontmatter[settings.endDateProp] = ensureISOSuffix(input.end);
		if (input.allDay === false) Reflect.deleteProperty(frontmatter, settings.endDayProp);
	}
	if (input.allDay !== undefined) {
		frontmatter[settings.allDayProp] = input.allDay;
	}

	applyMetadataFields(frontmatter, settings, bundle, input);

	if (input.frontmatter) {
		Object.assign(frontmatter, input.frontmatter);
	}
}

export function buildEditFrontmatterPatch(bundle: CalendarBundle, input: PrismaEditEventInput): FrontmatterPatch {
	const settings = bundle.settingsStore.currentSettings;
	const supplied = structuredClone(input);
	const keys = new Set(Object.keys(supplied.frontmatter ?? {}));
	if (supplied.start !== undefined || supplied.end !== undefined || supplied.allDay !== undefined) {
		for (const key of [
			settings.startDateProp,
			settings.endDateProp,
			settings.startDayProp,
			settings.endDayProp,
			settings.allDayProp,
		])
			keys.add(key);
	}
	for (const [present, key] of [
		[supplied.categories !== undefined || supplied.title !== undefined, settings.categoryProp],
		[supplied.location !== undefined, settings.locationProp],
		[supplied.participants !== undefined, settings.participantsProp],
		[supplied.skip !== undefined, settings.skipProp],
	] as const)
		if (present && key) keys.add(key);
	if (supplied.markAsDone !== undefined) {
		keys.add(settings.statusProperty);
		for (const configured of [settings.customDoneProperty, settings.customUndoneProperty]) {
			const parsed = parseCustomDoneProperty(configured);
			if (parsed) keys.add(parsed.key);
		}
	}
	return frontmatterOwnedChanges(keys, (fm) => patchEditFrontmatter(fm, settings, bundle, supplied));
}
