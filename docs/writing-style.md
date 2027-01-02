# Documentation style guide

Vif docs are working documents for people installing, operating, or changing the software. They should sound like notes from the maintainers: direct, specific, and easy to check against the code.

This guide applies to the root [README](../README.md), everything under `docs/`, release notes, and contributor docs. Internal project history and step logs belong in [PLAN.md](../PLAN.md) and [CHANGELOG.md](../CHANGELOG.md).

## What good documentation does

- Answers the reader's next question in the first screen: what this is, whether it fits, how to try it, and where to read more.
- Leads with plain facts. A first sentence such as "Vif is restaurant software for full-service dining rooms in Quebec" works better than a slogan.
- Shows the shortest working path with tested commands, prerequisites, and expected output. Put full reference tables in a linked guide.
- Uses active voice and names the actor. "The migration job creates the schema" is clearer than "the schema is created".
- States limits plainly. Say what is sandbox-only, what is not implemented, what is manual, and what has not been verified on a given platform.
- Keeps one owner per fact. Link to the detailed guide instead of repeating the same table in three places.
- Uses sentence-case headings and descriptive link text. "Install with Docker Compose" is better than "Click here".
- Mixes paragraph, list, table, and code formats based on the content. Prose explains decisions. Bullets list parallel items. Tables compare values. Code blocks show commands.
- Adds alt text to every image, including the SVG banner in the README.
- Leaves a clear next step at the end of a page, such as a verification command or a related guide.

## What to keep out

Think of this as the negative prompt for any doc change.

### Tone and wording

- Hype adjectives without evidence: "blazing fast", "seamless", "powerful", "robust", "comprehensive", "cutting-edge", "world-class", "best-in-class", "revolutionary", "game-changer", "effortless", "elegant".
- Chatbot artifacts: "Certainly", "Of course", "Here's a breakdown", "Let me know if", "I hope this helps", "Great question".
- Filler phrases: "It is worth noting that", "At the end of the day", "In today's fast-paced world", "It is important to note".
- Significance inflation and fancy verbs: "serves as", "boasts", "stands as", "testament to", "pivotal", "leverage", "utilize", "delve", "empower", "elevate", "unlock".
- The "It is not just X, it is Y" construction, and three-item synonym chains used for rhythm.
- Cheerleading, self-congratulation, and generic uplift. State the feature and the limit.
- Claims that are not measured. Use a measured number, a file name, or nothing. Never invent benchmarks, quotes, users, or dates.
- Visible uncertainty from a real maintainer is fine when it is honest: "not verified on macOS yet" is useful.

### Formatting that looks generated

- Em dashes used as all-purpose connectors. Use a period, comma, colon, or parentheses, then read the sentence again. Keep dashes only where they are part of a product string, a range, or a command.
- Decorative horizontal rules between sections. Headings already divide a page.
- Emoji as heading prefixes or list markers.
- Bold text applied to whole sentences or to every bullet lead-in. Reserve bold for UI labels, flags, and short defined terms.
- A bullet list where a short paragraph would be easier to read. Do not write every section as three matching bullets.
- Walls of badges, visitor counters, live stats cards, typing SVGs, and third-party widgets that break or add noise.
- A table of contents on a short page. GitHub already builds an outline.
- Nested heading levels used to fake indentation.
- Placeholders left in published docs: `[Insert ...]`, `TODO`, sample URLs that look real, or copied credentials.
- Internal step labels such as `STEP-044` in user-facing titles and intros. Keep them in `PLAN.md`, changelogs, test names, and evidence records where they help trace work.

### Structure and maintenance

- Marketing copy on a technical page. Do not sell the product to someone who is already reading the install guide.
- Huge feature inventories that restate the API or database. Summarize what the reader can do and link to the reference.
- Duplicated setup steps in three files that drift apart. Keep one canonical quickstart and link to it.
- Installation instructions that were not run on a clean checkout.
- Screenshots or examples that show fictional data without saying it is fictional.
- Commands without a language tag, expected result, or working directory when those matter.
- Secrets, tokens, real contact data, guest data, or card data in examples. Use `.example` domains and obvious placeholders.

## Page shapes

**README:** banner or screenshot, one-sentence description, small badge row, a short pitch, the working quickstart, self-hosting path, curated doc links, status, community links, license. Put the first runnable command high on the page. Keep the deeper reference in `docs/`.

**Task guide:** what it does, what you need first, numbered steps with real commands, how to verify the result, how to undo or recover, and links to related pages.

**Reference:** exact names, defaults, accepted values, and security notes. Tables are appropriate here. State whether a value is required in production and what happens when it is missing.

**Runbook:** trigger, symptoms, owner, escalation, ordered steps, rollback, and verification. Use direct imperative steps. Safety warnings stay explicit.

**Release note:** what changed for the reader, fixes, upgrade notes, and verification. Link to the full changelog for detail instead of repeating it.

## Before you commit

Ask two questions about the diff:

1. What makes this page read as machine-written or padded?
2. What can I cut, merge, or verify so the remaining text is more useful?

Then run the relevant checks:

```bash
pnpm test:docs
pnpm prelaunch:check
```

Use `pnpm test` for code changes, `pnpm test:compliance` for privacy or runbook changes, and `pnpm test:pilot` for pilot-readiness docs. Do not reword a required safety instruction unless you also update the check that protects it.
