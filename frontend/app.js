/*
 * GameHub - frontend/app.js
 * Main Vue application: page state, game cards, search, library and preference actions.
 * Authors: Hadrien Chenal (initial application, GameCard, search filters, preferences, play timer),
 *          Mathias Aubry (library state, add/remove, notifications, error handling),
 *          Rayan Abdelmeguid (profiles)
 */
import {
  getGame,
  getRandomGame,
  getLibrary,
  removeGameFromLib,
  addGameToLib,
  updateEntry,
  updatePreferences,
  toggleGamePlay
} from "./api.js";

import {
  lNotifications,
  dismissNotification,
  notify
} from "./notifications.js";


import {
  EntryEditor
}from "./EntryEditor.js";

import {
  ProfileSelector
}from "./ProfileSelector.js";

const { createApp, ref, computed } = Vue;
// Author: Hadrien Chenal
function describeGame(g) {
  return `${g.name} (${g.min_players}-${g.max_players} players, ` +
         `${g.playing_time} min, complexity ${g.complexity.toFixed(1)})`;
}


// Author: Hadrien Chenal; library button states and entry editor: Mathias Aubry
// Component: one game card with its button
const GameCard = {
  props: ["game", "inLibrary", "pending", "libraryReady", "editable", "preferencePending", "playPending"],
  emits: ["add", "remove", "preference", "not-in-library", "play"],
  components: { EntryEditor },
  computed: {
    label() {
      return describeGame(this.game);
    },
  },
  methods: {
    onClick() {
      if (this.pending || !this.libraryReady) return;
      if (this.inLibrary) {
        this.$emit("remove", this.game.id);
      } else {
        this.$emit("add", this.game.id);
      }
    },
    togglePreference(field) {
      if (this.preferencePending) return;
      this.$emit("preference", this.game.id, field, !this.game[field]);
    },
  },
  template: `
    <li :class="['game-card', { favorite: game.favorite, hidden: game.hidden }]">
      <span class="game-label">{{ label }}</span>
      <div class="card-actions">
        <button class="icon-button favorite-toggle" type="button"
                :class="{ active: game.favorite }"
                :aria-label="game.favorite ? 'Remove from favorites' : 'Add to favorites'"
                :aria-pressed="game.favorite"
                :disabled="preferencePending"
                @click="togglePreference('favorite')">{{ game.favorite ? "♥" : "♡" }}</button>
        <button class="icon-button hidden-toggle" type="button"
                :class="{ active: game.hidden }"
                :aria-label="game.hidden ? 'Show this game' : 'Hide this game'"
                :aria-pressed="game.hidden"
                :disabled="preferencePending"
                @click="togglePreference('hidden')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path>
            <circle cx="12" cy="12" r="3"></circle>
            <line v-if="!game.hidden" x1="3" y1="3" x2="21" y2="21"></line>
          </svg>
        </button>
      </div>
      <entry-editor v-if="editable && inLibrary && game.status !== undefined" :game="game" @not-in-library="$emit('not-in-library', $event)"></entry-editor>
      <button v-if="editable" class="play-button"
              :class="{ stopping: game.playing_since !== null }"
              :disabled="playPending"
              @click="$emit('play', game.id)">
        <span class="play-icon" aria-hidden="true">
          {{ game.playing_since !== null ? "■" : "▶" }}
        </span>
        <span>{{ playPending ? "Saving..." : (game.playing_since !== null ? "Stop" : "Play") }}</span>
      </button>
      <button :disabled="pending || !libraryReady || (editable && game.playing_since !== null)"
              @click="onClick">
        {{ pending
          ? (inLibrary ? "Removing..." : "Adding...")
          : (!libraryReady ? "Loading library..." : (inLibrary ? "Remove" : "Add to library")) }}
      </button>
    </li>`,
};

// Application root - Author: Hadrien Chenal (library state: Mathias Aubry, profile state: Rayan Abdelmeguid)
createApp({
  components: { GameCard, ProfileSelector },
  setup() {
    // Interface state: when these change, the page updates by itself
    const players = ref("");
    const maxTime = ref("");
    const maxComplexity = ref("");
    const source = ref("catalog");
    const includeHidden = ref(false);

    const games = ref([]);
    const count = ref(null);
    const listSource = ref("catalog");   // source used for the displayed list
    const randomGame = ref(null);
    const noRandom = ref(false);
    const libraryIds = ref(new Set());
    const pendingIds = ref(new Set());
    const preferencePendingIds = ref(new Set());
    const playPendingIds = ref(new Set());
    const libraryReady = ref(false);
    const activeProfile = ref(
    localStorage.getItem("gamehub_active_profile") || "default"
    );

    const switchingProfile = ref(false);

    const message = computed(() => {
      if (count.value === null) return "";
      const shown = games.value.length;
      return `${count.value} games found` +
             (count.value > shown ? ` (showing ${shown})` : "");
    });

    // Author: Mathias Aubry
    function operationErrorMessage(receipt, operation) {
      if (receipt.status === null) {
        return "Can't reach the server. Check that it is running and try again.";
      }

      const messages = {
        add: "The game could not be added. Please try again.",
        remove: "The game could not be removed. Please try again.",
        search: "The search failed. Please try again.",
        random: "Could not pick a random game. Please try again.",
      };
      return messages[operation] ?? "Something went wrong. Please try again.";
    }

    // Author: Mathias Aubry
    function setLibraryMembership(id, isInLibrary) {
      const updatedIds = new Set(libraryIds.value);
      if (isInLibrary) {
        updatedIds.add(id);
      } else {
        updatedIds.delete(id);
      }
      libraryIds.value = updatedIds;
    }

    // Author: Mathias Aubry
    function setPending(id, isPending) {
      const updatedIds = new Set(pendingIds.value);
      if (isPending) {
        updatedIds.add(id);
      } else {
        updatedIds.delete(id);
      }
      pendingIds.value = updatedIds;
    }

    // Author: Mathias Aubry
    function removeFromLibraryResults(id) {
      if (listSource.value !== "library") return;
      games.value = games.value.filter((game) => game.id !== id);
      if (count.value !== null) {
        count.value = Math.max(0, count.value - 1);
      }
    }

    // Author: Mathias Aubry
    async function loadLibrary() {
      const receipt = await getLibrary();
      if (!receipt.ok) {
        const sticky = true;
        notify("Your library could not be loaded.", "error", sticky, {
          label: "Retry",
          action: loadLibrary,
        });
        return;
      }

      libraryIds.value = new Set(receipt.data.map((game) => game.id));
      libraryReady.value = true;
    }

    // Author: Mathias Aubry
    async function runNotificationAction(notification) {
      const action = notification.action;
      dismissNotification(notification.id);
      if (action) await action();
    }

    // Author: Hadrien Chenal
    // Blank fields are simply not sent, so the backend ignores them
    function buildParams(usedSource) {
      const params = new URLSearchParams({ source: usedSource });
      if (includeHidden.value) params.append("include_hidden", "true");
      const filled = (v) => v !== "" && v !== null;
      if (filled(players.value)) params.append("players", players.value);
      if (filled(maxTime.value)) params.append("max_time", maxTime.value);
      if (filled(maxComplexity.value)) params.append("max_complexity", maxComplexity.value);
      return params;
    }

    // Authors: Mathias Aubry, Hadrien Chenal
    async function search() {
      const usedSource = source.value;
      randomGame.value = null;
      noRandom.value = false;
      const receipt = await getGame(buildParams(usedSource));
      if (!receipt.ok) {
        notify(operationErrorMessage(receipt, "search"), "error");
        return false;
      }
      games.value = receipt.data.games;
      count.value = receipt.data.count;
      listSource.value = usedSource;
      return true;
    }

    // Author: Mathias Aubry
    async function pickRandom() {
      randomGame.value = null;
      noRandom.value = false;
      const receipt = await getRandomGame(buildParams(source.value));
      if (!receipt.ok) {
        if (receipt.status === 404) {
          noRandom.value = true;
          return;
        }
        notify(operationErrorMessage(receipt, "random"), "error");
        return;
      }
      randomGame.value = receipt.data;
    }

    // Author: Mathias Aubry
    async function addGame(id) {
      if (pendingIds.value.has(id)) return;
      setPending(id, true);
      try {
        const receipt = await addGameToLib(id);
        if (receipt.ok || receipt.status === 409) {
          if (receipt.ok && receipt.data) {
            games.value = games.value.map((game) =>
              game.id === id ? { ...game, ...receipt.data } : game
            );
          }
          setLibraryMembership(id, true);
          return;
        }
        if (receipt.status === 404) {
          notify("This game could not be found in the catalog.", "error");
          return;
        }
        notify(operationErrorMessage(receipt, "add"), "error");
      } finally {
        setPending(id, false);
      }
    }

    // Author: Mathias Aubry (409 active-session message: Hadrien Chenal)
    async function removeGame(id) {
      if (pendingIds.value.has(id)) return;
      const gameName = games.value.find((game) => game.id === id)?.name ?? "Game";
      setPending(id, true);
      try {
        const receipt = await removeGameFromLib(id);
        if (receipt.ok || receipt.status === 404) {
          setLibraryMembership(id, false);
          removeFromLibraryResults(id);
          if (receipt.ok) {
            notify(`${gameName} removed from your library.`, "success");
          }
          return;
        }
        if (receipt.status === 409) {
          notify("Stop the play timer before removing this game.", "error");
          return;
        }
        notify(operationErrorMessage(receipt, "remove"), "error");
      } finally {
        setPending(id, false);
      }
    }
    // Author: Mathias Aubry
    function handleGameNotInLibrary(id) {
      setLibraryMembership(id, false);
    }
    // Author: Hadrien Chenal
    async function togglePlay(id) {
      if (playPendingIds.value.has(id)) return;
      const currentGame = games.value.find((game) => game.id === id);
      if (!currentGame) return;

      const updatedIds = new Set(playPendingIds.value);
      updatedIds.add(id);
      playPendingIds.value = updatedIds;
      try {
        const receipt = await toggleGamePlay(id);
        if (!receipt.ok) {
          notify("The play session could not be updated. Please try again.", "error");
          return;
        }
        Object.assign(currentGame, receipt.data);
      } finally {
        const remainingIds = new Set(playPendingIds.value);
        remainingIds.delete(id);
        playPendingIds.value = remainingIds;
      }
    }

    // Author: Hadrien Chenal (fallback when the refresh fails: Mathias Aubry)
    async function updatePreference(id, field, value) {
      if (preferencePendingIds.value.has(id)) return;
      const currentGame = games.value.find((game) => game.id === id);
      if (!currentGame) return;

      const updatedIds = new Set(preferencePendingIds.value);
      updatedIds.add(id);
      preferencePendingIds.value = updatedIds;
      try {
        const receipt = await updatePreferences(id, { [field]: value });
        if (!receipt.ok) {
          notify("This game preference could not be updated. Please try again.", "error");
          return;
        }

        currentGame[field] = value;
        const gameName = currentGame.name;
        if (field === "favorite") {
          notify(
            value
              ? `${gameName} added to favorites.`
              : `${gameName} removed from favorites.`,
            "success"
          );
        } else if (field === "hidden") {
          const visibilityNote = value && includeHidden.value
            ? " It remains visible because Show hidden games is enabled."
            : "";
          notify(
            value
              ? `${gameName} hidden from search results.${visibilityNote}`
              : `${gameName} is no longer hidden.`,
            "success"
          );
        }

        if (field === "hidden" && value && !includeHidden.value) {
          const refreshed = await search();
          if (!refreshed) {
            games.value = games.value.filter((game) => game.id !== id);
            if (count.value !== null) {
              count.value = Math.max(0, count.value - 1);
            }
          }
          return;
        }
        games.value = [...games.value].sort(
          (first, second) => Number(second.favorite) - Number(first.favorite)
        );
      } finally {
        const remainingIds = new Set(preferencePendingIds.value);
        remainingIds.delete(id);
        preferencePendingIds.value = remainingIds;
      }
    }

    // Author: Rayan Abdelmeguid
    async function changeProfile(id) {
      activeProfile.value = id;
      switchingProfile.value = true;

      games.value = [];
      count.value = null;
      randomGame.value = null;
      noRandom.value = false;

      libraryIds.value = new Set();
      libraryReady.value = false;

      try {
          await loadLibrary();
          await search();
      } finally {
          switchingProfile.value = false;
      }
  }

    void loadLibrary();

    return {
      players, maxTime, maxComplexity, source, includeHidden,
      games, listSource, randomGame, noRandom, message,
      libraryIds, pendingIds, preferencePendingIds, playPendingIds, libraryReady,
      search, pickRandom, addGame, removeGame, togglePlay, updatePreference,  describeGame,
      lNotifications, dismissNotification, runNotificationAction,handleGameNotInLibrary,
      activeProfile,switchingProfile,changeProfile,
    };
  },
}).mount("#app");