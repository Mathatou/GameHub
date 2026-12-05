from pathlib import Path
from contextvars import ContextVar

ACTIVE_PROFILE = ContextVar(
    "active_profile",
    default="default"
)


def get_profile_file(pFile: Path) -> Path:
    profile_id = ACTIVE_PROFILE.get()

    if profile_id == "default":
        return pFile

    return pFile.parent / "profiles" / profile_id / pFile.name