# GameHub - backend/main.py
# Controller: FastAPI application, HTTP routes, error handlers, static frontend.
# Authors: Hadrien Chenal (application setup, catalog search, random pick, preferences and play routes),
#          Mathias Aubry (library routes and exception handlers),
#          Rayan Abdelmeguid (profile middleware and profile routes)
from pathlib import Path
from typing import Literal, Optional
import random
import shutil

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse

from .data import load_games
from .filters import filter_games
from .library import (
    update_entry,
    read_lib,
    remove_from_lib,
    add_to_lib,
    join_records_and_library,
    InvalidEntryError,
    IDNotFoundInLibraryError,
    IDAlreadyExistsError,
    GameCurrentlyPlayingError,
    toggle_play,
)
from .preferences import (
    read_preferences,
    update_preferences,
    InvalidPreferencesError,
)
from uuid import UUID
from .profiles import ACTIVE_PROFILE
BASE_DIR = Path(__file__).resolve().parent.parent

app = FastAPI(title="Board Game Finder")
GAMES = load_games()

# Author: Rayan Abdelmeguid
@app.middleware("http")
async def profile_middleware(request, call_next):
    profile_id = request.headers.get(
        "X-Profile-ID", "default"
    )

    if profile_id != "default":
        try:
            profile_id = str(UUID(profile_id))
        except ValueError:
            return JSONResponse(
                status_code=400,
                content={"detail": "Invalid profile ID"}
            )

    token = ACTIVE_PROFILE.set(profile_id)

    try:
        return await call_next(request)
    finally:
        ACTIVE_PROFILE.reset(token)

# Exception handlers - Author: Mathias Aubry (GameCurrentlyPlayingError and InvalidPreferencesError handlers registered by Hadrien Chenal)
# === EXCEPTION HANDLERS ===
@app.exception_handler(InvalidEntryError)
async def invalid_entry_handler(request, exc):
    return JSONResponse(
        status_code=422,
        content={"detail": str(exc)}
    )

@app.exception_handler(IDNotFoundInLibraryError)
async def not_found_handler(request, exc):
    return JSONResponse(
        status_code=404,
        content={"detail": str(exc)}
    )

@app.exception_handler(IDAlreadyExistsError)
async def already_exists_handler(request, exc):
    return JSONResponse(
        status_code=409,
        content={"detail": str(exc)}
    )

@app.exception_handler(GameCurrentlyPlayingError)
async def game_currently_playing_handler(request, exc):
    return JSONResponse(
        status_code=409,
        content={"detail": str(exc)}
    )

@app.exception_handler(InvalidPreferencesError)
async def invalid_preferences_handler(request, exc):
    return JSONResponse(
        status_code=422,
        content={"detail": str(exc)}
    )
# === EXCEPTION HANDLERS ===

# Author: Hadrien Chenal (library source filter: Mathias Aubry)
def search(players, max_time, max_complexity, source, pLib, include_hidden=False):
    only_ids = pLib.keys() if source == "library" else None
    preferences = read_preferences()
    hidden_ids = {
        game_id for game_id, values in preferences.items()
        if values.get("hidden", False)
    }
    favorite_ids = {
        game_id for game_id, values in preferences.items()
        if values.get("favorite", False)
    }
    return filter_games(
        GAMES,
        players,
        max_time,
        max_complexity,
        only_ids,
        excluded_ids=None if include_hidden else hidden_ids,
        favorite_ids=favorite_ids,
    )


# Author: Hadrien Chenal
def add_preferences(records):
    preferences = read_preferences()
    for record in records:
        values = preferences.get(record["id"], {})
        record["favorite"] = values.get("favorite", False)
        record["hidden"] = values.get("hidden", False)
    return records


# Author: Hadrien Chenal (library source handling: Mathias Aubry)
@app.get("/games")
def get_games(players: Optional[int] = Query(None, ge=1),
              max_time: Optional[int] = Query(None, ge=1),
              max_complexity: Optional[float] = Query(None, ge=1, le=5),
              include_hidden: bool = False,
              source: Literal["catalog", "library"] = "catalog"):
    lib = read_lib() 
    result = search(players, max_time, max_complexity, source, lib, include_hidden)
    if source == "library":
        result = add_preferences(
            join_records_and_library(result.head(50).to_dict("records"), lib)
        )
        return {"count": len(result), "games": result[:50]}
    records = add_preferences(result.head(50).to_dict("records"))
    return {"count": len(result), "games": records}


# Author: Hadrien Chenal (library source handling: Mathias Aubry)
@app.get("/games/random")   # must be declared before any /games/{id} route
def random_game(players: Optional[int] = Query(None, ge=1),
                max_time: Optional[int] = Query(None, ge=1),
                max_complexity: Optional[float] = Query(None, ge=1, le=5),
                include_hidden: bool = False,
                source: Literal["catalog", "library"] = "catalog"):
    lib = read_lib()
    result = search(players, max_time, max_complexity, source, lib, include_hidden)
    if result.empty:
        raise HTTPException(404, "No game matches these criteria")
    if source == "library":
        result = join_records_and_library(result.to_dict("records"), lib)
        random_index = random.randint(0, len(result)-1)
        return add_preferences([result[random_index]])[0]
    return add_preferences([result.sample(1).iloc[0].to_dict()])[0]

# Authors: Hadrien Chenal (route), Mathias Aubry (library join)
@app.get("/library")
def get_library():
    lib = read_lib()
    records = GAMES[GAMES["id"].isin(lib.keys())].to_dict("records") 
    return join_records_and_library(records, lib) 

# Authors: Hadrien Chenal (route), Mathias Aubry (library model call)
@app.post("/library/{game_id}")
def add_to_library(game_id: int):
    if not (GAMES["id"] == game_id).any():
        raise HTTPException(404, "Unknown game")
    return add_to_lib(game_id)
    
# Authors: Hadrien Chenal (route), Mathias Aubry (library model call)
@app.delete("/library/{game_id}")
def remove_from_library(game_id: int):
    if not (GAMES["id"] == game_id).any():
        raise HTTPException(404, "Unknown game")
    return {"library_size": remove_from_lib(game_id)}

# Author: Hadrien Chenal
@app.post("/library/{game_id}/play")
def toggle_game_play(game_id: int):
    return toggle_play(game_id)
        
# Author: Mathias Aubry
@app.patch("/library/{game_id}")
def update_library(game_id: int, body : dict):
    # let body be a dict so that it is catched by the Exceptions
    game = GAMES[GAMES["id"] == game_id]
    if game.empty:
        raise HTTPException(404, "Unknown game")
    min_players = int(game.iloc[0]["min_players"])
    max_players = int(game.iloc[0]["max_players"])
    return update_entry(game_id, (min_players, max_players),body)

# Author: Hadrien Chenal
@app.patch("/games/{game_id}/preferences")
def update_game_preferences(game_id: int, body: dict):
    if not (GAMES["id"] == game_id).any():
        raise HTTPException(404, "Unknown game")
    return update_preferences(game_id, body)

# Author: Rayan Abdelmeguid
@app.post("/profiles/{profile_id}")
def create_profile(profile_id: UUID):
    profile_dir = (
        BASE_DIR / "data" / "profiles" / str(profile_id)
    )

    profile_dir.mkdir(parents=True, exist_ok=True)

    return {"success": True}

# Author: Rayan Abdelmeguid
@app.delete("/profiles/{profile_id}")
def delete_profile(profile_id: UUID):
    profile_dir = (
        BASE_DIR / "data" / "profiles" / str(profile_id)
    )

    if profile_dir.exists():
        shutil.rmtree(profile_dir)

    return {"success": True}

# Must stay last: serves the frontend at http://localhost:8000/
app.mount("/image", StaticFiles(directory=BASE_DIR / "image"), name="images")
app.mount("/", StaticFiles(directory=BASE_DIR / "frontend", html=True), name="frontend")