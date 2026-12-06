# Game preferences and play tracking

**Author: Hadrien Chenal**

This document describes the favorite, hidden-game, and play-tracking features: the controls shown in the interface, the frontend-to-backend request paths, validation, sorting, and persistent data.

## 1. Feature overview

| Feature | Available in | Stored in |
|---|---|---|
| Favorite toggle | Catalog and library game cards | `data/game_preferences.json` |
| Hide/show toggle | Catalog and library game cards | `data/game_preferences.json` |
| Include hidden games option | Search and random-selection options | Frontend state; sent as a query parameter |
| Play/Stop session timer | Library results | `data/library.json` |
| Play count and total time adjustments | Library card editor | `data/library.json` |

Favorites and hidden status are catalog-wide preferences, independent of the user's library. Play count, total play time, and an active session belong to a library entry. Consequently, removing a game from the library removes its play-tracking data, but leaves its favorite/hidden preferences intact.

## 2. Favorites and hidden games

### Card controls

`GameCard` in `frontend/app.js` displays the heart and eye controls on each result card:

- The heart reads `game.favorite`: an outline heart means false, and a filled heart means true.
- The eye reads `game.hidden` and toggles the hidden flag.
- `togglePreference(field)` emits a `preference` event containing `game.id`, the field name (`favorite` or `hidden`), and the opposite of the current boolean.
- `preferencePendingIds` disables the controls while a preference request for that game is in progress.

The card controls are revealed when the card is hovered or receives keyboard focus. `frontend/style.css` gives favorite cards a distinct background, and styles the active favorite icon.

`frontend/index.html` connects the card's `preference` event to `updatePreference` in the root Vue app. It also declares the **Show hidden games** checkbox, bound to `includeHidden`; changing the checkbox starts a new search.

### Saving a preference

The save sequence is:

1. `GameCard.togglePreference(field)` emits `preference`.
2. `frontend/index.html` forwards the event to `updatePreference(id, field, value)` in `frontend/app.js`.
3. `updatePreference` checks `preferencePendingIds`, then calls `updatePreferences(id, body)` in `frontend/api.js`.
4. `updatePreferences` sends `PATCH /games/{game_id}/preferences` with a JSON body such as `{"favorite": true}`.
5. `update_game_preferences` in `backend/main.py` verifies that the game exists in the catalog and calls `update_preferences` in `backend/preferences.py`.
6. `update_preferences` accepts a non-empty object containing only `favorite` and/or `hidden`, and requires boolean values. It merges the partial update with existing values and persists the result.
7. On success, the frontend updates `currentGame[field]`. Changing a favorite immediately re-sorts the visible list. Hiding a game while hidden games are excluded triggers a refresh so the card disappears.

Invalid preference objects are returned as HTTP 422 errors. The preference file is created when the first preference is saved; missing per-game values default to false.

### Preference persistence format

`backend/preferences.py` uses `PREFERENCES_FILE`, which resolves to `data/game_preferences.json`. The JSON object is keyed by game ID (represented as a string in JSON):

```json
{
  "13": {
    "favorite": true,
    "hidden": false
  }
}
```

`read_preferences()` converts the keys to integers for use by Python code. Favorite/hidden values are not stored in `library.json`, so adding or removing a game from the library does not reset them.

### Favorite ordering

On a new search, `search()` in `backend/main.py` reads preferences and constructs `favorite_ids` from the IDs whose `favorite` value is true. It passes that set to `filter_games()` in `backend/filters.py`.

After applying the normal filters, `filter_games()` first orders records by `owned_users` descending. If there are favorites, it adds a temporary `_favorite` column using `id.isin(favorite_ids)`, then sorts by `_favorite` descending and `owned_users` descending. The temporary column is removed before returning results. This puts all favorites before non-favorites while preserving the popularity order within each group. Sorting occurs before the `/games` route limits the visible records to 50.

For an already displayed list, `updatePreference()` also sorts the current `games` array by `favorite` after a successful toggle. That gives immediate feedback without waiting for another request.

### Hidden games and search parameters

`includeHidden` is held in the Vue app in `frontend/app.js`. `buildParams(usedSource)` adds `include_hidden=true` when the checkbox is enabled. Both `search()` and `pickRandom()` use `buildParams`, so the option applies to catalog/library searches and random selection.

In `backend/main.py`, `search(..., include_hidden=False)` builds `hidden_ids` and passes it to `filter_games()` as `excluded_ids`. When `include_hidden` is false, hidden IDs are excluded. When true, `excluded_ids` is omitted and hidden games can appear. Since both `GET /games` and `GET /games/random` use `search()`, hidden games are excluded from random selection by default as well.

`add_preferences(records)` adds `favorite` and `hidden` booleans to results before they are returned to the interface. New catalog records therefore have explicit false values even when no preference has yet been saved.

### Action feedback and tester feedback

After a preference update succeeds, `updatePreference()` in `frontend/app.js` displays a success notification:

- Favoriting or unfavoriting a game confirms that it was added to or removed from favorites.
- Hiding or showing a game confirms the change. If **Show hidden games** is enabled, the hide notification clarifies that the game remains visible because hidden games are included.
- The eye icon is crossed out when its action is to hide a game, and becomes an open eye when its action is to show a hidden game.

These changes followed a usability test. The tester understood the Play button and its effects clearly, found the Favorite button relatively quickly, and noticed the favorite color change. They noticed the favorite-first search ordering later, but still considered the interaction acceptable. The Hide action was less clear: the card disappeared immediately, and the eye symbol suggested viewing rather than hiding. In response, the interface now confirms favorite and hide changes with notifications, and uses a crossed-out eye for the hide action to make its meaning clearer.

## 3. Play count and total playing time

### Library entry fields

Play tracking is part of the library entry in `data/library.json`:

| Field | Purpose | Stored value |
|---|---|---|
| `plays_count` | Number of completed play sessions | Non-negative integer |
| `total_playing_seconds` | Sum of completed session durations, plus manual adjustments | Non-negative integer, in seconds |
| `playing_since` | Start time of an active session, or `null` when stopped | Unix timestamp in seconds |

`DEFAULT_ENTRY` in `backend/library.py` sets these to `0`, `0`, and `null` for a newly added game. `read_lib()` merges `DEFAULT_ENTRY` into existing records, so entries saved before these fields existed continue to load.

The time is stored in seconds so a timed session can be accumulated precisely to the nearest second. The UI displays rounded minutes.

### Play / Stop request flow

The Play/Stop control is rendered by `GameCard` in `frontend/app.js` for library results. Its icon, text, and red active-state style depend on `game.playing_since`: `null` means **Play** (triangle), otherwise it means **Stop** (square). Each game's timer is independent.

1. Clicking the button emits a `play` event with `game.id`.
2. `frontend/index.html` routes `@play` to `togglePlay(id)` in `frontend/app.js`.
3. `togglePlay` checks `playPendingIds` to avoid duplicate requests for the same game. It finds the matching object in `games` as `currentGame`, marks the ID pending, and calls `toggleGamePlay(id)`.
4. `toggleGamePlay` in `frontend/api.js` sends `POST /library/{game_id}/play`.
5. `toggle_game_play` in `backend/main.py` calls `toggle_play(pID)` in `backend/library.py`.
6. `toggle_play` loads the library with `read_lib()` and finds the selected entry:
   - If `entry["playing_since"] is None`, it records `time.time()` in `playing_since` and saves the entry. This starts the session without incrementing the completed-play count.
   - Otherwise, it calculates `elapsed_seconds` from the stored timestamp, increments `plays_count` by one, adds the elapsed time to `total_playing_seconds`, clears `playing_since`, and saves.
7. The route returns the updated entry. `togglePlay` copies that response onto `currentGame` with `Object.assign`, which lets Vue update the button and summary. The ID is removed from `playPendingIds` in `finally`, including when the request fails.

`write_lib()` persists the library to `data/library.json`. Because the start timestamp is persisted, an active session remains active after the browser is refreshed or the backend is restarted. The Remove button is disabled while a timer is active, and `remove_from_lib()` also rejects removal with `GameCurrentlyPlayingError` as a backend safeguard.

The elapsed total and count update on Stop, when the session duration is known. The timer does not continuously update the displayed total while running; the card instead displays **In progress**.

### Manual stat controls

`EntryEditor` in `frontend/EntryEditor.js` is rendered for a game that is in the library while the library results are displayed. It shows the play summary, **Reset time stats**, and manual adjustment controls:

- `Times played`: −1 or +1 to `plays_count`.
- `Total playing time (min)`: −300 or +300 seconds (five minutes) to `total_playing_seconds`.
- Decrement actions clamp the value to zero; negative values cannot be produced by the controls.
- **Reset time stats** sends zero updates for both fields.

The editor uses its existing `requestChange()` / `processQueue()` mechanism, which keeps changes responsive in the UI and sends updates sequentially per card. Each change calls `updateEntry()` in `frontend/api.js`, which sends a `PATCH /library/{game_id}` request. `update_library()` in `backend/main.py` looks up the game's player range and calls `update_entry()` in `backend/library.py`.

`update_entry()` only accepts the known library-entry fields. It validates `plays_count` and `total_playing_seconds` as actual non-negative integers (booleans and fractional values are rejected), then applies the partial change and writes the library. The frontend displays `Math.round(total_playing_seconds / 60)` minutes.

Manual adjustments are allowed while a timer is active, keeping implementation and UI rules simple. Resetting statistics does not clear `playing_since`; if the user later stops that session, the session's count and duration are added back to the reset values.

## 4. End-to-end data map

| User action | Frontend | HTTP request | Backend logic | Persistent data |
|---|---|---|---|---|
| Favorite/unfavorite | `GameCard.togglePreference` → `updatePreference` | `PATCH /games/{id}/preferences` | `update_game_preferences` → `update_preferences` | `data/game_preferences.json` |
| Hide/show a game | `GameCard.togglePreference`; optional `search()` refresh | `PATCH /games/{id}/preferences`; then `GET /games` if needed | Preference update; search filters `hidden_ids` | `data/game_preferences.json` |
| Search favorites/hidden | `buildParams()` → `search()` | `GET /games?...` | `search()` → `filter_games()` → `add_preferences()` | Reads `data/game_preferences.json` |
| Pick random | `buildParams()` → `pickRandom()` | `GET /games/random?...` | `random_game()` uses `search()` | Reads `data/game_preferences.json` |
| Start/stop a play session | Play button → `togglePlay` | `POST /library/{id}/play` | `toggle_game_play` → `toggle_play` | `data/library.json` |
| Adjust/reset play stats | `EntryEditor.requestChange()` → `processQueue()` | `PATCH /library/{id}` | `update_library` → `update_entry` | `data/library.json` |

## 5. Main files

| File | Responsibility for these features |
|---|---|
| `frontend/app.js` | Game-card controls, `updatePreference`, `togglePlay`, frontend pending-ID sets, search and random query parameters |
| `frontend/EntryEditor.js` | Library-only play summary, manual `+`/`−` controls, reset action, queued field updates |
| `frontend/index.html` | Hidden-games checkbox and event bindings from `<game-card>` to app handlers |
| `frontend/api.js` | `updatePreferences`, `toggleGamePlay`, and existing library update helpers |
| `frontend/style.css` | Favorite/hidden icons, favorite card style, Play/Stop state, play-stat editor layout |
| `backend/main.py` | Search/random API routes, preference and timer routes, conversion of model errors to HTTP responses |
| `backend/preferences.py` | Read, validate, merge, and persist favorite/hidden preferences |
| `backend/filters.py` | Hidden-ID exclusion and favorite-first result ordering |
| `backend/library.py` | Library defaults, play timer state transitions, play-stat validation and JSON persistence |
| `data/game_preferences.json` | Favorite and hidden state by catalog game ID; created on first saved preference |
| `data/library.json` | Library entry fields, including play count, total seconds, and active timer timestamp |

## 6. Verification performed

During implementation, backend smoke checks exercised preference persistence, search ordering, hidden-game filtering, timer start/stop, cumulative time/count updates, validation of manual stat values, and independent timers. Browser checks exercised the heart and eye controls, the Show hidden games checkbox, Play/Stop, stat increments, and reset. Python compilation and `git diff --check` were also run.

## 7. AI assistance

An AI assistant was used to support the technical reasoning and implementation of these features. It helped trace the frontend-to-backend data flows, discuss where to persist preferences and play-session values, draft and refine parts of the code, and verify behavior during development.
