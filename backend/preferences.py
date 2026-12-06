from pathlib import Path
import json
from .profiles import get_profile_file


PREFERENCES_FILE = Path(__file__).resolve().parent.parent / "data" / "game_preferences.json"


class InvalidPreferencesError(Exception):
    pass


def read_preferences() -> dict[int, dict[str, bool]]:
    preferences_file = get_profile_file(PREFERENCES_FILE)

    if not preferences_file.exists():
        return {}

    data = json.loads(preferences_file.read_text())

    return {int(key): value for key, value in data.items()}


def update_preferences(game_id: int, changes: dict) -> dict[str, bool]:
    if not isinstance(changes, dict) or not changes:
        raise InvalidPreferencesError("Preferences must be a non-empty object.")

    allowed_keys = {"favorite", "hidden"}
    if not set(changes).issubset(allowed_keys):
        raise InvalidPreferencesError("Only 'favorite' and 'hidden' can be updated.")
    if any(type(value) is not bool for value in changes.values()):
        raise InvalidPreferencesError("Preference values must be booleans.")

    preferences = read_preferences()
    current = {"favorite": False, "hidden": False}
    current.update(preferences.get(game_id, {}))
    current.update(changes)
    preferences[game_id] = current

    preferences_file = get_profile_file(PREFERENCES_FILE)

    preferences_file.parent.mkdir(
        parents=True, exist_ok=True
    )

    preferences_file.write_text(json.dumps(preferences))
    return current
