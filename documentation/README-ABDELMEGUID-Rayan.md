# GameHub – Profiles, personal comments and play history

Author: Rayan Abdelmeguid (xabdelr00)

This document describes my contributions to GameHub: profile management,
independent libraries, personal comments and the latest game session display.
It explains the GUI controls, frontend-to-backend data flow, persistent
storage, user feedback and instructions for running the application.

## 1. Feature overview

Feature                         | Available in       | Stored in
--------------------------------|--------------------|-------------------------
Profile creation and renaming   | Profile sidebar    | Browser localStorage
Profile selection               | Profile sidebar    | Browser localStorage
Profile deletion                | Profile sidebar    | Browser and server
Independent libraries           | My library         | Profile-specific JSON
Independent preferences         | Game cards         | Profile-specific JSON
Personal comments               | Library editor     | library.json
Latest game session             | Library editor     | library.json
Winner editing/session deletion | Library editor     | library.json

Profiles allow several users to share the same application without mixing
personal data. The game catalog remains shared. No online account is required.

## 2. Profile management

### Sidebar controls

ProfileSelector.js displays the available profiles and highlights the active
profile. The Add profile button creates a profile, the pencil opens an inline
name editor, and the cross deletes a non-default profile.

The default profile can be renamed but cannot be deleted. New profiles use
UUID identifiers, so changing a display name does not change the identity of
its stored data. Duplicate profile names are rejected.

The profile list and selected identifier are stored in localStorage using
 gamehub_profiles and gamehub_active_profile. They are restored when the
application is opened again.

### Switching profiles

1. The user selects a profile in the sidebar.
2. The selector communicates the change to the root Vue application.
3. The application updates the active profile and clears the previous
   profile's displayed results and library state.
4. The API client sends the selected identifier in the X-Profile-ID header.
5. The backend reads the corresponding library and preferences.
6. Vue updates the interface without a full page reload.

### Server communication and data isolation

The shared API client in frontend/api.js carries the profile identifier in
HTTP requests. Middleware in backend/main.py validates the identifier and
associates it with the current request. The storage helper in
backend/profiles.py resolves the appropriate data file.

Default profile:
    data/library.json
    data/game_preferences.json

Additional profiles:
    data/profiles/<profile-id>/library.json
    data/profiles/<profile-id>/game_preferences.json

Profile creation and deletion use POST and DELETE /profiles/{id}. Deleting
an additional profile also removes its associated server-side data.

Creation and deletion require server confirmation. A server availability
check before opening the rename editor prevents renaming when the server is
already unavailable. Failed operations produce an error notification using
the existing notification system.

## 3. Personal comments

The comment field is integrated into the existing EntryEditor component.
The input event detects text changes without requiring a Save button.
The existing requestChange/processQueue mechanism handles queued updates.

The API client sends PATCH /library/{game_id} with a partial JSON body:

    {"comment": "Great game to play with friends."}

The backend validates the update and saves it to the active profile's library.
The comment belongs to the library entry, not to the shared catalog.

## 4. Play history and latest game session

### Session data

The existing Play/Stop feature is extended to record completed sessions in
play_history. Each session contains the following fields:

    date              Session date/time
    duration_seconds  Session duration in seconds
    players           Number of players, or null if unspecified
    winner            Editable winner name

When a running session is stopped, the backend records the session alongside
the existing cumulative play statistics. The history is stored in the
selected profile's library.

### Latest game display

The Last game played section displays only the most recent session instead
of listing the complete history. This reduces the height and visual density
of the library editor. Earlier sessions remain stored in the backend.

The user can edit the winner or delete the displayed session. Changes are
sent through the existing library update queue and PATCH endpoint. Deleting
a history entry does not automatically recalculate cumulative play statistics.

## 5. End-to-end data map

User action          | Frontend                  | HTTP request
---------------------|---------------------------|---------------------------
Create profile       | ProfileSelector           | POST /profiles/{id}
Delete profile       | ProfileSelector           | DELETE /profiles/{id}
Rename profile       | Inline name editor        | Availability check;
                     |                           | name saved in localStorage
Switch profile       | Selector and root app     | GET /library; GET /games
Save comment         | EntryEditor update queue  | PATCH /library/{id}
Record session       | Existing Play/Stop button | POST /library/{id}/play
Edit/delete session  | EntryEditor update queue  | PATCH /library/{id}

The active profile header determines which server-side data is accessed.

## 6. Main files and authorship

File                         | My contribution
-----------------------------|----------------------------------------------
frontend/ProfileSelector.js  | Profile management GUI and local persistence
frontend/app.js              | Profile switching and reactive data refresh
frontend/index.html          | Profile selector integration and event binding
frontend/api.js              | Profile header and profile-related requests
frontend/EntryEditor.js      | Comment autosave and latest session controls
frontend/style.css           | Profile sidebar and session display styles
backend/profiles.py          | Profile-specific storage management
backend/main.py              | Profile middleware and management endpoints
backend/library.py           | Session fields, validation and profile storage
backend/preferences.py       | Profile-specific preference storage

The existing game search, library editor infrastructure, notification system,
favorites, hidden games and base play timer were developed collaboratively
or by other team members. My changes extend these existing components.
Personal contributions should be identified by authorship comments in the
submitted source files.

## 7. User testing and feedback

A friend tested the application as an end-user and provided feedback on the
profile management and game session features. The following changes were
made in response:

- Duplicate names: added name validation.
- Server unavailable: added checks for profile operations and notifications.
- Crowded play history: replaced the full list with the latest session.
- Profile deletion: extended deletion to remove associated data.

The main lessons were to keep the interface simple, avoid displaying failed
operations as successful, and manage the entire lifecycle of profile data.
A complete second external-user test after the corrections is not documented.

## 8. AI assistance

Ai was used to, suggest and refinecode, troubleshoot integration issues and 
improve the interface following user feedback. The suggestions were adapted 
to the existing project structure.
