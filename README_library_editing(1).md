# Library entry editing: feature documentation

Author of this feature: Mathias Aubry
Scope: editing four attributes of a saved game **in place**, from the Vue card down to `library.json` and back to the screen.

---

## 1. What the feature does

In the **My library** tab, each game card shows an editor with four controls. Each change is sent to the server **the moment the user interacts**. There is no Save button and no form, and the page never reloads.

| Attribute | Control | Allowed values | Default when a game is added |
|---|---|---|---|
| `status` | dropdown | `to_play`, `played`, `loaned` | `to_play` |
| `my_rating` | five stars | integer 1 to 5 | `null` (no star lit) |
| `preferred_group_size` | stepper (- / +) | integer from the game's `min_players` to `max_players` | `null` (shown as `-`) |
| `category` | dropdown | `solo`, `friends`, `party`, `family` | `null` ("Choose a category...") |

Design rules:

- **No clearing.** A value cannot be set back to empty. The "Choose a category..." option is disabled, and the stepper's first "+" gives `min_players`. `null` is only a valid *stored default*, never a valid *incoming change*.
- **Optimistic update.** The screen changes at once. The server's answer then confirms the value, or the control rolls back.
- **One field per request.** A request carries only the field that changed.
- **The screen never keeps a value the server rejected**, unless a newer choice for that same field is waiting.

The editor appears only when all three conditions hold: the displayed list is the library list (`listSource === 'library'`), the game is in the library (`inLibrary`), and the record contains the entry fields (`game.status !== undefined`).

---

## 2. Architecture

```
Browser (Vue)                              Server (FastAPI)
─────────────────────────────              ───────────────────────────────
GameCard ─ EntryEditor.js ─┐               main.py   routes + error handlers
app.js (page state)        ├─ api.js ───►  library.py Model (rules + file)
notifications.js ──────────┘  (fetch)      data/library.json (persistence)
```

### Model (`backend/library.py`)

A library entry:

```json
{ "40692": { "status": "played", "my_rating": 5, "preferred_group_size": 3, "category": "family" } }
```

- The file is an object: **game id (as text) → entry**. JSON keys are always text, so `read_lib` converts them back to integers. Forgetting this makes filters silently match nothing.
- The Model never mentions HTTP. It raises three errors, and `main.py` translates them.

| Function | Receives | Returns | Raises |
|---|---|---|---|
| `read_lib()` | nothing | whole library (id → entry). Empty if the file is missing | |
| `write_lib(lib)` | whole library | nothing | |
| `add_to_lib(id)` | game id | the new default entry | `IDAlreadyExistsError` |
| `remove_from_lib(id)` | game id | the new library size | `IDNotFoundInLibraryError` |
| `update_entry(id, player_range, changes)` | id, `(min_players, max_players)`, partial changes | the **full** updated entry | `IDNotFoundInLibraryError`, `InvalidEntryError` |
| `join_records_and_library(records, lib)` | game records, library | records merged with their entry fields | |

`update_entry` validation (**all or nothing**: every field is checked before anything is merged, and the file is written once at the end, so a rejected request changes nothing):

- the game must be in the library;
- the changes must be a dictionary with only the four known field names;
- a present field must not be `null`;
- `my_rating` and `preferred_group_size` must be real integers (not text, not `true`, not `4.5`), the rating between 1 and 5, the group size within the game's player range, bounds included;
- `status` and `category` must be strings from their allowed lists.

An empty `{}` is a harmless success: it checks that the game is in the library and returns the entry.

The Model receives the player range as a parameter instead of importing the dataset. This avoids a circular import with `main.py` and lets the Model be tested without starting a server.

### API (`backend/main.py`)

| Method and route | Body | Success | Errors |
|---|---|---|---|
| `GET /games` | query: `players`, `max_time`, `max_complexity`, `source` | `{count, games}` (first 50) | 422 (query validation) |
| `GET /games/random` | same query | one game | 404 no match |
| `GET /library` | | all library games with their entry fields | |
| `POST /library/{id}` | | the new entry | 404 unknown game, **409** already in library |
| `DELETE /library/{id}` | | `{"library_size": n}` | 404 unknown game or not in library |
| `PATCH /library/{id}` | JSON object with changes, e.g. `{"my_rating": 4}` | the full updated entry | 404 unknown game or not in library, 422 invalid |

- For `source=library`, search results are merged with the entry fields **after** filtering and the 50-result limit, so the filter stays unchanged and the count is unaffected. Catalog results carry no entry fields; their absence means "not in my library".
- The `PATCH` body is a plain dictionary on purpose. A stricter schema would make FastAPI a second validator with different rules (it can convert `"5"` to `5` or drop unknown fields), so the Model is the single judge.
- Three `@app.exception_handler`s translate Model errors once: `InvalidEntryError` → 422, `IDNotFoundInLibraryError` → 404, `IDAlreadyExistsError` → 409.

### Frontend

| File | Responsibility |
|---|---|
| `frontend/api.js` | The **only** file that calls `fetch`. Every call returns one uniform `Receipt` (`ok`, `status`, `data`, `error`) and never throws. `ok` is true only for a 2xx answer with a readable JSON body. `status` is `null` when the server was never reached. Special cases (a 409 on add counts as success) are decided by the caller, not here. |
| `frontend/notifications.js` | Page-level message stack: success 3 s, error 5 s, at most 5 visible, sticky messages with an optional action button, identical messages merged. |
| `frontend/EntryEditor.js` | The per-card editor: displayed and confirmed values, the queue, per-field errors. |
| `frontend/app.js` | Page state: `libraryIds` (loaded once at startup), `pendingIds`, add/remove/search handlers. |

---

## 3. Source-level chain: changing one attribute

Example: the user clicks the 4th star.

| # | Step | File and function |
|---|---|---|
| 1 | Click on the star | `EntryEditor.js` template `@click="setRating(n)"`, then `setRating` |
| 2 | Immediate display and queueing | `requestChange`: skips if the value equals the displayed one, clears the field's error, sets `displayed[field]`, stores the value in `waiting[field]`, starts the sender |
| 3 | One request at a time | `processQueue` (`busy` guard): takes a field out of `waiting`, then `await sendChanges` |
| 4 | HTTP call | `sendChanges` → `api.js updateEntry` → `request` (`PATCH /library/{id}`, JSON body, `Content-Type` header) |
| 5 | Route | `main.py update_library`: looks the game up in the dataset (404 if absent), builds the player range, calls the Model |
| 6 | Model operation | `library.py update_entry`: validate everything, merge, write |
| 7 | Persistence | `library.py write_lib` → `data/library.json` |
| 8 | Error translation | `main.py` exception handlers |
| 9 | Feedback | `sendChanges` reads the `Receipt`: success fills `confirmed` from the answer; failure rolls back and sets `errors[field]`; 404 emits `not-in-library` |

### State inside the editor

| State | Per | Role |
|---|---|---|
| `displayed` | field | what the control shows. Changes immediately on interaction |
| `confirmed` | field | what the server last accepted. **Only ever filled from the server's answer.** It is what a rollback restores |
| `errors` | field | message shown beside that control |
| `waiting` | card | newest unsent value per field |
| `busy` | card | true while a request is in flight (one request per card at a time) |
| `available` | card | set to false after a 404 |

### Handling an answer

| Answer | Rule |
|---|---|
| Success | `confirmed` gets all four values from the response. `displayed` is updated from the response only for fields **not** in `waiting`. The field's error is cleared |
| Failure, 404 | `waiting` is emptied, the editor hides, a message is shown, and `not-in-library` is emitted |
| Failure, field is in `waiting` | Nothing visible. The newer request will settle the field |
| Failure, field not in `waiting` | `displayed[field]` returns to `confirmed[field]`, and the error message is shown under the control |

The rollback asks "is **this field** in `waiting`?", not "is the queue empty?". Otherwise a failed rating would never roll back just because a status change happened to be waiting.

---

## 4. How an item is added and removed

**Add**

1. `GameCard.onClick` emits `add`.
2. `app.js addGame` marks the id pending (the button shows "Adding...", disabled) and calls `addGameToLib` (`POST /library/{id}`).
3. `main.py add_to_library` checks the game exists in the dataset (404), then calls `library.add_to_lib`, which creates the default entry and writes the file.
4. The answer is the new entry. The page merges it into that game's record **before** adding the id to `libraryIds`, so a freshly created editor starts from the new defaults.
5. A 409 (already in the library) is treated as success and is silent, because the user's goal is reached.

**Remove**

1. `GameCard.onClick` emits `remove`, then `app.js removeGame` calls `removeGameFromLib` (`DELETE /library/{id}`).
2. `library.remove_from_lib` deletes the entry and returns the new size.
3. On success the page removes the id from `libraryIds`, removes the card and lowers the count if the library list is displayed, and shows a success message.
4. A 404 means the game is already gone. It is handled silently like a success.

The page owns the set of ids (`libraryIds`) and the set of pending ids. A card never decides by itself that a game was added: the button follows the server's confirmed answer.

---

## 5. What happens on a server error

A `fetch` can fail in two different ways. `api.js` handles both in one place: it throws when the server is unreachable (reported as `status: null`), and it returns normally with a non-2xx status when the server answers with an error. Callers read the `Receipt` and never touch `fetch`.

| Operation | Server unreachable | 404 | 409 | 422 / 500 |
|---|---|---|---|---|
| Add | Button returns to "Add to library", network message | "Could not be found in the catalog" message | Silent, shown as added | "Could not be added" message |
| Remove | Card stays, network message | Silent, card goes | n/a | "Could not be removed" message |
| Edit a field | Field rolls back, message under it | Editor hides, page updates the id set, message | n/a | Field rolls back, message under it |
| Search / random | Network message, previous results stay | random: "No game matches" | n/a | Message |
| Startup library load | Sticky message with a Retry button, card buttons disabled until loaded | same | n/a | same |

User-facing wording is written in the frontend and is never the server's raw text. The server's `detail` can be a string or a list, depending on who produced the error.

The startup Retry button dismisses the message first, then re-runs the load. If it fails again, a fresh sticky message appears.

---

## 6. Behavior when the user acts quickly

- **Same field, several clicks (3, 4, 5):** each click updates the screen at once and overwrites the waiting value. Only the first and the last are sent (3, then 5). The 4 is never sent.
- **Different fields:** both go out, one after the other.
- **Different cards:** each card has its own queue, so cards do not block each other.
- **One request per card at a time** removes the out-of-order problem: a slow answer for an old value can never overwrite a newer choice.
- Add and remove use a pending state per game id (button "..."), which also blocks double clicks.

---

## 7. Ownership

### Files written entirely for this feature
- `backend/library.py` (Model)
- `frontend/api.js`
- `frontend/notifications.js`
- `frontend/EntryEditor.js`

### Junctions: shared files edited
`git blame -w -C` on these files shows that the lines I wrote are the ones listed below. The remaining lines are the **base prototype**. In `frontend/app.js` for example, `GameCard` and the search form code come from that base, while the library id set, the pending state, the add/remove rewrite and the `GameCard` changes are mine.

| File | Changes |
|---|---|
| `backend/main.py` | Model imports; three exception handlers; library routes now call the Model; `search()` reads the library once; join step for `source=library`; `PATCH /library/{id}` |
| `frontend/app.js` | imports; `libraryIds`, `pendingIds`, `libraryReady`; `loadLibrary`, `addGame`, `removeGame`, `search`, `pickRandom` through `api.js`; `GameCard` props and re-emitted `not-in-library` event; `handleGameNotInLibrary`; registration of `EntryEditor` |
| `frontend/index.html` | `type="module"` script; notification block; new props and event on `<game-card>` |
| `frontend/style.css` | notification, editor and star styles |

### Data-loading work (mine, but not GUI functionality)
The dataset download script (`getDataset.py`), the data cleaning in `data.py`, and the setup and launch scripts. This work supports the team and is **not** part of the interactive feature described in this document.

### Not mine
The base prototype of the interface and API (the initial `app.js`, `index.html`, `style.css` and `main.py` routes).

---

## 8. Testing

- The Model test suite (in `library.py main()`) covers valid and partial updates, empty updates, group-size range boundaries, non-dictionary input, and failure cases including invalid ratings, values, fields, and ids.
- API checks were done through FastAPI's `/docs` page: 200, 404, 409 and 422 cases for each library route.
- Frontend checks were done by hand: request counts in the browser's Network tab, a throttled slow server (a temporary `sleep` in the route) to test the queue, a stopped server to test rollback and messages, and a hand-edited `library.json` to test the 404 path.

---

## 9. Known limits

- **Stale copy.** The editor copies its record once at creation. Later changes to the record (for instance a hand-edited file) show up only after a reload.
- **Concurrent writes on the server.** `update_entry` reads, changes and writes the whole file. Two requests from different cards at the same instant could lose one write. A lock around read-change-write would fix it.
- **Notification order.** When the list is full, a duplicate message can evict an unrelated one before merging. `remainingSeconds` redraws every 100 ms.
- **No timeout.** A server that accepts a connection and never answers leaves a button on "...".
- **Search order.** Two quick searches can finish out of order, so an older answer could overwrite a newer one.
- **Empty 200 body.** The success branch assumes the PATCH answer carries the entry. `api.js` cannot currently produce an empty body, but nothing forbids it.
- **No pagination.** Search shows the first 50 results. Library-tab results are converted and merged in full before slicing, unlike the catalog branch.
- **Single shared library, no accounts.**
- **Accessibility.** Stars are clickable spans, not buttons, so they are not keyboard-accessible.
- **Vue from a CDN.** The page needs an internet connection to start.

---

## 10. User research

No user session was recorded for this feature. The scenario assumed is: *a player has just finished a game and wants to log it, with their rating, how many people played, and how they would categorize the game.* The choice of the four attributes, the controls and the optimistic update are **design decisions made by reasoning, not observed**, and should be verified with a real session. Planned test: a short recorded think-aloud session on the finished editor, with a task phrased as a situation ("you just finished Carcassonne with friends; record that you played it and liked it") and no explanation of the interface.


---

## 11. Tools and assistance

- The **design of this feature** (attributes, API, validation rules, error handling, queue and rollback rules) was worked out step by step in a guided conversation with an AI assistant (Claude).
- The **code** in the files listed above was written and tested by the author, with assistant-provided skeletons for some of the Vue component steps. The stylesheet for the notifications and the editor, and the initial Model test scaffolding, were generated.
