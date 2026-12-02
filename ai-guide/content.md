# Content: lessons, units, levels, test items

The content model grew in layers, and each layer added a new file rather than extending the old one. The vitest suite is the de facto schema, so **run `npm test` after any content change.**

## Anatomy of one lesson

Lesson `food-1` exists in all of these places:

| Where | What | Enforced by |
|---|---|---|
| `src/data/lessons/food.ts` | `Lesson` object: id, title, vocab, exercises, xpReward | `src/data/lessonContent.test.ts` |
| `src/data/lessonMeta.ts` | `LESSON_META['food-1']`: cefr, skills, prereqs, goalWeight | `src/data/lessonMeta.test.ts` |
| `src/content/lessons/food/food-1/01-…md` … `04-…md` | Four reading chapters | `src/content/deepLessons.test.ts`, `lessonContent.test.ts` |
| **or** `src/interactive/registry.ts` + `src/interactive/lessons/…` | Interactive walkthrough that *replaces* the reading chapters | Exempts the lesson from the chapter tests |
| Adaptive test bank (automatic) | Each exercise becomes item `lesson-food-1-<exerciseIndex>` | `src/data/testItemBank.integrity.test.ts` |

### Rules the tests enforce

- Lesson ids are globally unique, conventionally `<unitId>-<n>`.
- Every lesson has **at least 2** each of `multiple-choice`, `fill-blank` and `translation`.
- MC: `answer` is one of `options`, and the options are distinct.
- Fill-blank: the `prompt` contains `___`.
- `LESSON_META` keys must equal the set of lesson ids **exactly**: no missing and no extra entries. Prereqs must exist and must not form a cycle. Each lesson needs some `goalWeight` ≥ 2.
- Reading chapters: **exactly 4** files, each with a `# Title` over 10 characters and a body over **200 words** (over **300** for bridge/B1/B2 lessons).
- Bridge/B1/B2 lessons: ≥ 7 vocab, **exactly 6** exercises (2/2/2), typed answers ≤ 9 words with no `( ) / ·`.

### Traps

- **The content folder name is `unit.slug`, not the TS filename.** The grammar unit's slug is `grammar`, but its data file is `lessons/grammar-survival.ts`.
- **Chapter order comes from the filename sort.** Keep the `01-`…`04-` prefixes.
- Give each vocabulary item and exercise a permanent `id` unique within its lesson and item type. Existing numeric strings preserve the keys in older saves. For new items choose a fresh ID and keep it with the item when reordering. Never reuse a removed item’s ID.
- An exercise's `explanation` is what learners see after a miss. The product's whole pitch is "mistakes that teach", so always write one.
- Voice: `funnyNote` and the unit `funnyDescription` are meant to be wry and practical. Read a neighbouring lesson before writing a new one.

## Adding a whole unit

1. Create `src/data/lessons/<unit>.ts` exporting `<camelCase>Lessons`.
2. Add the unit, its level, and the ordered lesson IDs to `src/data/unitCatalog.ts`.
3. Add `LESSON_META` entries for every lesson.
4. Add `src/content/lessons/<slug>/<lessonId>/` chapters (or register interactive lessons).
5. If it should have a badge, edit the `completeLesson` logic in `src/stores/progressStore.ts` (badges are hardcoded by unit id).
6. Update the unit count in `index.html`.

## Levels

Set one `Unit.level` in the catalog. The Home sections use `pre-a1`, `a1`, `a1-a2`, `a2`, `a2-b1`, `b1`, and `b2` in that order. The A1 completion badge uses the `a1` group. Placement bands and calibrated difficulty values are defined in `src/data/unitDifficulty.ts`. The path planner also uses the CEFR level of each lesson when available in `LESSON_META`.

## `unit12Mode`

`ProgressState.unit12Mode` and `isUnit12Unlocked()` gate the **slang** unit, which was once unit 12. It defaults to `'full-freedom'` (open from the start); choosing `'earned-reward'` in Settings requires finishing 2 non-slang units instead. The name is historical, so don't go looking for a twelfth unit.

## Adaptive-test items

- `ITEM_BANK` = derived items (534, one per lesson exercise, resolved live from lesson data) + authored items (`src/data/testItems/*.ts`, aggregated in `authoredTestItems.ts`).
- Authored items can use **topics that aren't units** (`b1-media`, `housing`, …). Each needs an entry in `SYNTHETIC_TOPIC_META` in `testItemBank.ts`, or the results UI shows a 📌 with the raw id.
- `a`/`b` are 2PL parameters; `c` (guessing floor) is computed for MC items as 1/numOptions. Don't hand-set it.

## Interactive lessons

`src/interactive/registry.ts` maps a lesson id to a lazy loader. Five exist: `building-blocks-4`, `pronouns-4`, `numbers-2`, `numbers-3` and `past-tenses-2`. A registered lesson skips the Markdown chapters entirely, so `building-blocks` has only 3 chapter folders for its 4 lessons. That is intentional.
