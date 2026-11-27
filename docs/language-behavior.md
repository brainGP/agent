# Mongolian command handling

The command pipeline preserves raw submitted text and interprets it using the account timezone. It combines deterministic rules, optional local Ollama normalization and private accepted examples. It does not retrain model weights after each message.

## Supported examples

| Input | Result |
|---|---|
| `10 tsagt nom unshih, 11t bagsh ruu zalgah` | Ном унших at 10:00 and Багш руу залгах at 11:00. Both durations stay unknown. |
| `margaash 12 tsagaas nom unshina` | Add at 12:00 to tomorrow's plan and open it. |
| `nuguudur 14t gym yvah` | Use today + two days in the account timezone. |
| `ter udur 13t bagsh ruu zalgah` | Use the currently selected plan's date. |
| `3 honogiin daraa 12t nom unshih` | Use today + three calendar days. |
| `ireh davaa garagt 9t hicheel` | Use the upcoming Monday. |
| `2026-12-01 10t nom unshih` | Use the explicit ISO date. |

`11t`, `11д`, `09:30-д`, full Mongolian clock suffixes and supported spoken numbers are normalized before splitting tasks. Known future-tense verbs such as `уншина` and `залгана` become readable task names. A person's name such as `Ням` is not a Sunday date unless a date cue is present.

Rules version 6 distinguishes greetings, thanks and affection from task requests. `Би сүндэрт хайр бай, сайн уу миний хайраа.` receives one conversational response and preserves the schedule. Greetings alongside actual tasks are skipped while the tasks are processed. Repeated clarification lines are removed both before saving new responses and when displaying older assistant history; stored history is preserved.

Messages and drafts support up to 8,000 characters. Sentences, numbered lists, bullets and `мөн` can separate activities; decimal durations such as `1.5 цаг` stay intact. Parenthesized details containing commas or connectors stay with their task. Titles remain limited to 180 characters, and the full submitted message remains in history. Unknown clauses are identified with one shared clarification request. Negative task clauses are skipped without discarding affirmative tasks elsewhere in the same message. Conditional clauses such as `Хэрэв завтай бол ...` ask for confirmation rather than becoming definite tasks. This is bounded rule coverage, not general Mongolian language understanding.

Tomorrow and the day after tomorrow are relative to the account's current day, not an already selected future date. `Тэр өдөр` / `энэ өдөр` / `тухайн өдөр` refer to the selected plan. Multiple different dates in one message trigger a clarification; tasks are not silently assigned to one of those dates. Recurring schedules and moving an existing task between days are not implemented; the app asks for clarification rather than duplicating or deleting that task.

## Everyday vocabulary and spelling

`backend/data/everyday-mongolian.js` adds authored aliases for cooking, grooming, household tasks, family errands, payments, work and entertainment. Full-phrase corrections resolve clear cases such as `usee tsasuulna` to `үсээ засуулах`, while `show nevtruuleg uzne` becomes `Шоу нэвтрүүлэг үзэх`. Whole-word lookup handles mixed scripts such as `neвtruuleg`. Task verb forms are mapped explicitly (`үзнэ` → `үзэх`, `төлнө` → `төлөх`); this is not unrestricted grammatical inflection or arbitrary typo correction.

Unknown Latin words stay recognizable instead of being transliterated one letter at a time. Known product names retain their authored capitalization. Original user messages remain unchanged in history. Negative forms such as `засуулахгүй` do not create tasks. Approved generated titles are refreshed through current spelling rules before personalization; explicit user title corrections remain authoritative. Existing saved tasks are not mass-renamed.

`tests/fixtures/everyday-planning.json` contains regression expectations across everyday domains and is included in `npm run eval:llm`. These are app-authored cases, not an independent benchmark or evidence of complete Mongolian fluency.

## Routing and persistence

For a fresh blank plan, a dated first command changes its date rather than creating an extra blank plan. For an existing conversation, a cross-day addition uses the most recently created plan on the requested date, or creates one if needed. Existing source-day tasks remain unchanged. Other plans on the same date are not merged.

The source revision, destination revision, messages, tasks, routing audit event and source request-to-result mapping commit in one transaction. Model inference runs before the transaction. A retry returns the same destination plan, including concurrent retries. Stale edits fail with 409. The frontend opens the returned plan and preserves any unsent draft already there. Adding tasks opens the schedule panel or mobile drawer; its button can still close and reopen it.

SQL startup adds the nullable `message_requests.result_conversation_id` column for old databases. Old request records continue to resolve to their source conversation. MongoDB uses the same optional field and indexes it. Deleting a plan removes request mappings pointing to it as either source or destination.

## Personal adaptation

All submitted messages, responses and validated interpretations are retained as account data. Only explicit task corrections and positive feedback create accepted private examples. Negative feedback removes an example from retrieval; disabling learning stops capture and use.

With Ollama available, relevant accepted examples are included in the normalization prompt. Without it, an accepted single-task example can supply a corrected title for the same normalized wording. For example, rename `10t deep work` to `Төвлөрч ажиллах`; `14t deep work` can then use that title at 14:00. The old 10:00 time and 60-minute duration are never copied. Multi-task snapshots are not used for this exact-title rule because their task mapping can be ambiguous.

Generated output is not automatically treated as a trusted training label. This is example retrieval and title personalization, not continual fine-tuning or a claim of general language fluency.

Likes and dislikes are attached to an assistant message and its preceding user input. Likes mark a response as approved and, when personal learning is enabled and the input/task pair validates, make it eligible as a private example. Dislikes record an issue category, optional comment and `needsReview` flag, and revoke approval of examples associated with that input, including when learning is switched off. Ratings and issue details survive reloads and are retained in the account export. A new response starts unrated. These review records support future fixes; submitting a dislike does not automatically rewrite the response or train model weights.

Capture and retrieval now reject social messages, unclear inputs and whole-day snapshots whose task count differs from the tasks requested by their message. Previously stored examples remain in exports but mismatched examples are excluded from use. This conservative check can skip context-dependent corrections; it avoids treating unrelated tasks as labels. Disabled learning and rejected feedback are respected in both model retrieval and title personalization. Authored examples in `backend/data/planning-examples.json` now include social distinctions and multi-task lists, with executable regression expectations.

## Local model availability

Install and start Ollama, then run `npm run setup:llm` and check Settings. Model unavailability or rejected output keeps the useful rule result; chat no longer appends a technical failure paragraph to every reply. Fallback metadata and the requested model remain in the interpretation event. A live Ollama inference session was not available during these changes.

Model output is rejected if it drops/invents an explicit clock time or duration, loses a task from a fully understood command, violates scheduling conflicts, swaps recognized activities between times, or changes validated intent semantics. A clear valid command is not replaced by an unnecessary model clarification. Fully understood long lists use the deterministic result directly; uncertain long inputs receive a larger bounded model context/output allowance. Social responses and protected negation/conditional/conflict decisions do not require a model rewrite.

## Vocabulary compatibility (2026-11-27)

The parser accepts phrase exports as either grouped arrays or form-to-canonical objects. `backend/data/scheduling-vocabulary.js` holds explicit scheduling aliases, contextual haircut corrections and future-tense task verbs that supplement the broader everyday dictionary. It does not apply fuzzy substitutions to unrelated names. Existing everyday-language and workflow regressions cover these normalized forms.
