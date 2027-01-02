# Documentation style guide

Vif docs should read like notes from maintainers: short, concrete, and easy to check against the code. This guide applies to the root [README](../README.md), `docs/`, release notes, and contributor docs. Project history and step tables stay in [PLAN.md](../PLAN.md) and [CHANGELOG.md](../CHANGELOG.md).

## Core rules

- Answer the reader's next question first: what this is, whether it fits, how to run it, where to go deeper.
- Prefer short paragraphs, active voice, present tense, and simple words. One idea per paragraph.
- Show the shortest working path with prerequisites, exact commands, and expected output.
- Link to reference pages instead of repeating the same table in several places.
- State limits plainly: sandbox-only, untested, manual, or unsupported.
- Use sentence-case headings, descriptive link text, and alt text on images.
- Keep one visible purpose per section. If a sentence adds no fact, step, reason, or warning, cut it.

## Anti-slop rules

### Content and tone

| Don't | Why it fails | Do |
| --- | --- | --- |
| Hype words: "blazing", "seamless", "powerful", "robust", "comprehensive", "cutting-edge", "effortless", "world-class" | Claims without evidence; readers cannot check them | Name the feature, measured result, or limit |
| Significance inflation: "testament to", "pivotal role", "marks a turning point", "underscores the importance" | Inflates the subject without informing the reader | State the consequence or delete the sentence |
| Generic attribution: "experts say", "widely considered", "many teams" | Vague authority; cannot be verified | Name the source, or cut the claim |
| Trailing analysis clauses: "..., highlighting the importance of..." | Adds fake depth | End at the fact |
| Negative parallelism: "It's not just X, it's Y" or "Not only X, but also Y" | Formulaic rhythm | State what it is once |
| Rule-of-three padding: "fast, reliable, and scalable" | Sounds balanced, often says one thing | Keep only the true item, or give specifics |
| Filler openers and transitions: "It's worth noting", "At the end of the day", "Moreover", "Additionally" | Delays the point | Start with the point |
| Chatbot phrasing: "Certainly", "Here's a breakdown", "Let me know if", "I hope this helps" | Assistant voice, not documentation | Delete |
| Meta-narration: "This section explains", "As discussed below" | Narrates instead of informing | State the content |
| Fancy verbs: "leverage", "utilize", "facilitate", "delve", "empower", "streamline", "harness", "elevate", "unlock" | Wordy or promotional | "use", "help", "start", "show", "cut" |
| Copula avoidance: "serves as", "boasts", "stands as" | Stiff, inflated | "is", "are", "has" |
| Brochure words: "vibrant", "nestled", "renowned", "rich heritage", "diverse array" | Travel-copy tone | A concrete place, number, or detail |
| Invented benchmarks, quotes, users, dates, or citations | False evidence | Measure it, link a source, or say it is unknown |
| Recap endings that repeat the page | Adds length, no value | End on the last real step or link |

### Formatting and layout

| Don't | Do |
| --- | --- |
| Em dashes as universal connectors | Use a period, comma, colon, or parentheses. Keep dashes only in product strings, ranges, or code. |
| Title Case headings in prose docs | Use sentence case. Keep product names and acronyms capitalized. |
| Bold applied to whole sentences or every bullet lead | Reserve bold for UI labels, flags, and short terms. |
| Emoji as heading prefixes or list markers | Use plain headings and bullets. |
| Horizontal rules between every section | Let headings divide the page. |
| Badge walls, visitor counters, live stat widgets | At most a few factual badges or one useful diagram. |
| A giant list where a short table or paragraph works | Pick the format that matches the content. Avoid identical three-bullet sections. |
| Arrow chains in prose: "A → B → C" | Write the relationship as a sentence, unless it is literal UI or code syntax. |
| A table of contents on a short page | GitHub already shows an outline. Add one only for long pages. |
| Too many GitHub alerts, nested alerts, or custom alert titles | Use `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, or `[!CAUTION]` sparingly, one or two per page, with the marker on its own line. |
| Placeholders, TODOs, or sample secrets left in published docs | Remove placeholders and use obvious `.example` values where an example is needed. |
| Huge feature inventories and API dumps | Summarize what the reader can do and link the reference. |
| Duplicate setup steps across pages | Keep one canonical quickstart and link to it. |
| Internal step labels in user-facing titles | Keep `STEP-###` in `PLAN.md`, changelogs, tests, and evidence. |

## Verify, do not trust memory

Do not trust model recall or internal training data for facts. Check each claim against a source you can see:

- Commands and scripts: read `package.json`, `scripts/`, and workflow files.
- Environment variables and defaults: read the config schema, `.env.example`, or deployment file.
- Versions and dependencies: read the manifests and lockfile.
- Links and paths: run `pnpm test:docs` and `pnpm prelaunch:check`.
- External behavior or standards: open the official documentation and link it.
- Behavior you cannot run or verify: say that it is unverified, or leave it out.

If a claim cannot be checked, do not write it as fact. Keep required safety and compliance text intact unless the code and its checks change together.

## Page shapes

- **README:** banner, one-sentence description, small factual badge row, short overview, architecture visual, quickstart, self-hosting path, compact link table, status, community, license.
- **Task guide:** what it does, requirements, numbered steps, verification, rollback or recovery, related links.
- **Reference:** exact names, defaults, accepted values, and security notes. Tables belong here.
- **Runbook:** trigger, symptoms, owner, escalation, steps, rollback, verification.
- **Release note:** what changed for the reader, fixes, upgrade notes, and verification. Link the changelog for detail.

## Before you commit

Ask: what makes this page read as machine-written or padded? What can I cut, merge, or verify?

Then run:

```bash
pnpm test:docs
pnpm prelaunch:check
```

Use `pnpm test` for code changes, `pnpm test:compliance` for privacy or runbook changes, and `pnpm test:pilot` for pilot docs.

## References checked 2027-01-02

- [Wikipedia: Signs of AI writing](https://en.wikipedia.org/wiki/Signs_of_AI_writing)
- [CantDetect: AI writing style guide](https://cantdetect.com/en/guides/ai-writing-style-guide)
- [Dynatrace: Remove AI writing patterns](https://styleguide.dynatrace.com/docs/best-practices/remove-ai-writing-patterns-from-content)
- [Google developer documentation style guide](https://developers.google.com/style)
- [GitHub Docs: Basic writing and formatting syntax](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax)
- [GitHub Docs: Adding an image with dark and light themes](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/quickstart-for-writing-on-github)
