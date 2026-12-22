---
title: Privacy & diagnostics
description: What stays on your device, what leaves it and when, and how diagnostics are redacted before you share them.
---

# Privacy & diagnostics

Prisma Calendar is local-first. Your notes, file names, and settings stay in your vault. There is no client-side telemetry or analytics to my servers, and nothing from your vault leaves your device without an explicit action or a feature you turn on yourself. The only request made by default is the anonymous release update check described below, which sends nothing from your vault and can be turned off.

## What leaves your device, and when

Three built-in features contact a server on their own, and each is documented where you meet it:

- **License verification** for Pro features — see [License & activation](./configuration/license) and the [privacy FAQ](./faq#-privacy--telemetry) for the exact fields sent.
- **The release update check** *(on by default)* — at most once every 24 hours per device, shortly after Obsidian starts, one anonymous HTTPS `GET` to GitHub's public API (`https://api.github.com/repos/Real1tyy/Prisma-Calendar/releases/latest`) to see whether a newer version is out. It carries nothing from your vault, no license key, device id or account; like any web request, GitHub sees your IP address. A newer version shows as the **Update available** pill and, depending on **Update notice**, as a startup notice whose **Update** button opens Obsidian's own community plugins page. Turn the check off with **Settings → General → Updates → Check for updates**. See [Check for Updates](./configuration/general#check-for-updates).
- **Release videos in the changelog** — while the changelog is open (it opens by itself after an update), each version you view asks my server whether it has a release video. The request carries only the plugin's name and that version number, with no id and nothing from your vault. See [Changelog viewer](./configuration/general#changelog-viewer).

**View unreleased** reads the public changelog page on this site, and only when you click it.

If you configure **Settings → General → Logging → Send to OpenTelemetry**, the plugin forwards your logs and traces to an OpenTelemetry (OTLP) collector URL that **you** supply. It starts off on every device, has no default endpoint and no built-in key, never sends anything to me, redacts note paths, property values, and note text by default (unless you switch on **Include full detail** for your own collector), and strips secrets in every mode. See [Send to OpenTelemetry](./configuration/general#send-to-opentelemetry).

Everything else — a log excerpt, a debug report, a bug report — leaves your device **only when you copy or send it yourself**, and you can read exactly what is attached before it goes anywhere.

## What a feedback report contains

**Settings → General → Send feedback** posts a report only when you click Submit. It contains exactly this, and nothing else:

| Always | Only if you choose it |
| --- | --- |
| The kind of report (bug, feature, feedback) and the description you typed | The [Doctor's](./troubleshooting#start-with-the-doctor) health check, when **Include a health check** is ticked — one line per check saying whether it passes, warns or fails |
| The plugin version, your Obsidian version, and your platform (`windows`, `macos`, `linux`, `android`, `ios`) | The redacted diagnostic bundle, when **Include recent logs** is ticked — recent warnings and errors plus the last fifteen minutes of activity |
| An anonymous, vault-local id so a duplicate submission can be collapsed | Screenshots you attach, up to three |
| | Your license key, on an activated Pro install — see below |
| | Your email address, when you type one into the **Email** field — see below |

The health check and the logs are **separate choices**, because they answer different questions: the health check is what the plugin thinks is wrong, the logs are the evidence behind it. Both are ticked for a bug report and cleared for anything else, and you can untick either one on its own. Both are redacted the same way as everything else described below.

**On a Pro install, your license key is attached by default** so the report can be linked to your account and answered against your subscription. The modal shows a checkbox saying so; clear it before submitting and the key stays on your device. On the free tier there is no key and no checkbox.

**When no license key is attached, the form offers an optional Email field** — on the free tier, or on Pro once you clear the license checkbox. Fill it in if you'd like a reply or don't mind a follow-up question, and I'll use it only to write back about that report. Leave it empty and no address is sent. While the license key is attached, the field is hidden: the key already links the report to your account, so I can reach you through it.

Nothing else identifying is sent: not your name, vault name, note contents, or settings. Expand **Review what's attached** in the modal to read the bundle before you send it.

## What diagnostics contain

Diagnostics are about the plugin's own behaviour: which feature ran, what it decided, and any error it hit. On your device the logs are **detailed** so a problem can be traced: they can include note paths and the property values involved — for example the value a repair replaced. They stay on your device; the log file is off unless you turn it on.

Whenever you copy, save, or send diagnostics, they are **anonymized and redacted** first:

| What | What you share instead |
| --- | --- |
| Folder and note names, including inside links | A short stable token per name, e.g. `vault://{3f2a1c}/{a1b2c3}.md`. Folder depth and the file extension stay, so structure is visible without the names. The same note always gets the same token, so a repeated problem with one note is still recognisable. |
| Your home directory and the vault's location on disk | Replaced by `vault://` or `home://`. |
| Property (frontmatter) values | The property **name** and the **type** of its value, e.g. `Attendees: [array:2]`. The value itself is removed. |
| Note text included in a log entry | Its type only, e.g. `[string]`. |
| License keys, API keys, tokens, passwords, authorization headers | **Always removed**, in every mode. There is no setting that includes them. |

The `.obsidian` folder marker may remain visible because it explains that a problem involved plugin
configuration. Its descendants — plugin names and configuration filenames — are tokenized too.

## A complete redaction example

This is an illustrative debug record before and after default redaction. The names and credential
below are made up. The short tokens in the redacted version are examples too: on your device, the
same real folder, note, or heading always receives the same token in a diagnostic bundle, but the
token does not reveal the original name.

**Before sharing — this stays on your device:**

```json
{
  "message": "Could not index C:\\Users\\Bob\\Documents\\Project Atlas\\Clients\\Northwind\\Roadmap 2026.md#Launch plan",
  "filePath": "C:\\Users\\Bob\\Documents\\Project Atlas\\Clients\\Northwind\\Roadmap 2026.md",
  "frontmatter": {
    "Client": "Northwind",
    "Attendees": ["Bob", "Marek"],
    "Budget": 48000
  },
  "configPath": "C:\\Users\\Bob\\Documents\\Project Atlas\\.obsidian\\plugins\\prisma-calendar\\data.json",
  "request": {
    "Authorization": "Bearer example-access-token-that-is-never-shared",
    "apiKey": "sk_live_example-key-that-is-never-shared"
  }
}
```

**What a default diagnostic contains instead:**

```json
{
  "message": "Could not index vault://{91ad3e}/{6f802b}/{c4e59a}.md#{7b31c0}",
  "filePath": "vault://{91ad3e}/{6f802b}/{c4e59a}.md",
  "frontmatter": {
    "Client": "[string]",
    "Attendees": "[array:2]",
    "Budget": "[number]"
  },
  "configPath": "vault://.obsidian/{4d2e71}/{0b843c}/{e29af5}.json",
  "request": {
    "Authorization": "[redacted:secret]",
    "apiKey": "[redacted:secret]"
  }
}
```

In other words: the support recipient can see that an index operation failed, that the note is three
folders deep, that it is a Markdown file with a heading, and which property names and value types
were involved. They can also see only the structural `.obsidian` marker, which says that a plugin
configuration path was involved; its plugin name, filename, and values are all tokenized.
They cannot see your Windows or macOS account name, vault location, folder names, note title,
heading, property values, configuration filename, or credentials. The same rules apply to Windows
drive paths, macOS volume paths, and network shares.

### Why `.obsidian` is visible

This is a deliberately small exception for **one generic folder name**, not a scan of your plugin
configuration. The redactor only sees a path string. If that string contains the literal directory
name `.obsidian`, it keeps that directory name so the recipient can distinguish a plugin-setting
issue from a note-path issue. It does not open, read, or understand any configuration file to make
that decision.

For example, the local path starts as:

```text
C:\Users\Bob\Documents\Project Atlas\.obsidian\plugins\prisma-calendar\data.json
```

It is transformed in four steps:

1. `C:\Users\Bob\Documents\Project Atlas` is recognized as the configured vault root and becomes
   `vault://`.
2. The literal structural directory `.obsidian` remains `.obsidian`.
3. Every following segment — `plugins`, `prisma-calendar`, and `data` — becomes a stable short token.
   The `.json` extension remains so the file type is still useful for diagnosis.
4. The result is `vault://.obsidian/{4d2e71}/{0b843c}/{e29af5}.json` (the exact number of tokens
   reflects the path's structure; tokens here are illustrative).

So the support recipient learns only, “a path under Obsidian's configuration folder was involved.”
They do **not** learn which plugin, which configuration file, or any configuration
content. If a path does not contain `.obsidian`, the marker is not added; it is never guessed.

## Including full detail

Anywhere diagnostics can be shared, an **Include full detail** switch is available. Turning it on
keeps real folder and note names, the vault's location, and property values, so someone you trust can
follow along with your actual setup. Secrets are still removed. The switch restates what it exposes,
and it is off by default. Review the exact attachment before you copy or send it.

## What redaction cannot do

Redaction works on text. A screenshot you attach to a report is not redacted — you see it before sending and decide whether to include it. The message you type yourself is sent as written.

For the legal terms, see the [Privacy Policy](https://matejvavroproductivity.com/privacy/?utm_campaign=prisma_calendar&utm_source=docs&utm_medium=content&utm_content=privacy-page).
