/*
 * GameHub - frontend/EntryEditor.js
 * Authors: Mathias Aubry (editor component, optimistic update queue, status/category/rating/group size, collapsible panel),
 *          Hadrien Chenal (play statistics editing), Rayan Abdelmeguid (comment, play history, active profile)
 */
// Per-card editor: accepts the game prop, emits not-in-library on a 404, and saves through updateEntry.
// Changes display immediately; successful responses confirm them, while failures roll back only
// when no newer value for that field is waiting.
import { updateEntry } from "./api.js";
import { notify } from "./notifications.js";
export const EntryEditor =
{
    props: ["game"],
    emits: ["not-in-library"],
    methods:
    {
        // Author: Mathias Aubry
        getErrorMessage(receipt)
        {
            if (receipt.status === 422)
            {
                return "That value wasn't accepted, so it was reset.";
            }
            if (receipt.status === null)
            {
                return "Couldn't reach the server. Your change was not saved.";
            }
            return "Your change could not be saved. Please try again.";
        },

        // Author: Mathias Aubry (accepted fields list: Hadrien Chenal)
        async sendChanges(value, field)
        {
            const acceptedFields = [
                'status', 'my_rating', 'preferred_group_size', 'category',
                'plays_count', 'total_playing_seconds', 'comment', 'play_history'
            ];
            const changes = field ? { [field]: value } : value;
            const fields = Object.keys(changes);
            if (fields.some((changedField) => !acceptedFields.includes(changedField)))
            {
                console.error(`Invalid field "${field}" is of type ${typeof value}.`);
                return;
            }
            Object.assign(this.displayed, changes);

            const receipt = await updateEntry(this.game.id, changes,this.profileId);
            if(receipt.ok)
            {
                for(const f of acceptedFields)
                {
                    this.confirmed[f] = receipt.data[f];
                    if (!Object.hasOwn(this.waiting, f))
                    {
                        this.displayed[f] = receipt.data[f];
                    }
                }
                this.errors[field] = null;
            }
            else
            {
                if (receipt.status === 404)
                {
                    this.waiting = {};
                    this.available = false;
                    notify(`This game is no longer in your library.`, "error");
                    this.$emit("not-in-library", this.game.id);
                    return;
                }

                if (!Object.hasOwn(this.waiting, field))
                {
                    this.errors[field] = this.getErrorMessage(receipt);
                    this.displayed[field] = this.confirmed[field];
                }
            }
        },
        // Author: Mathias Aubry
        requestChange(value, field)
        {
            if (value === this.displayed[field]) return;   // no-op rule
            this.errors[field] = null;
            this.displayed[field] = value;
            this.waiting[field] = value;
            void this.processQueue();
        },
        // Author: Mathias Aubry
        async processQueue()
        {
            if (this.busy) return;
            this.busy = true;
            try {
                while (Object.keys(this.waiting).length > 0) {
                    const field = Object.keys(this.waiting)[0];
                    const value = this.waiting[field];
                    delete this.waiting[field];
                    await this.sendChanges(value, field);
                }
            } finally {
                this.busy = false;
            }
        },
        // Author: Hadrien Chenal
        adjustPlayStat(field, amount)
        {
            this.requestChange(
                Math.max(0, this.displayed[field] + amount),
                field
            );
        },
        // Author: Hadrien Chenal
        resetPlayStats()
        {
            this.requestChange(0, "plays_count");
            this.requestChange(0, "total_playing_seconds");
        },
        // Author: Mathias Aubry
        onMinusClick() 
        {
            const current = this.displayed.preferred_group_size;

            if (current === null)return;

            if (current > this.game.min_players) 
                this.requestChange(current - 1,"preferred_group_size");
        
        },
        // Author: Mathias Aubry
        onPlusClick() 
        {
            const current = this.displayed.preferred_group_size;

            if (current === null) {
                this.requestChange(
                    this.game.min_players,
                    "preferred_group_size"
                );
                return;
            }

            if (current < this.game.max_players)
                this.requestChange(current + 1,"preferred_group_size" );
        },
        
        // setRating, setStatus, setCategory - Author: Mathias Aubry
        setRating(n) 
        {
            this.requestChange(n, 'my_rating');
        },
        setStatus(s)
        {
            this.requestChange(s, 'status');
        },
        setCategory(c)
        {
            this.requestChange(c, 'category');
        },
        // Author: Rayan Abdelmeguid
        setComment(c)
        {
            this.requestChange(c, 'comment');
        },
        // Author: Rayan Abdelmeguid
        formatSessionDate(date)
        {
            return new Date(date).toLocaleString();
        },
        // Author: Rayan Abdelmeguid
        setWinner(index, winner)
        {
            const history = this.displayed.play_history.map(
                (session, i) => i === index
                    ? { ...session, winner: winner }
                    : session
            );

            this.requestChange(history, 'play_history');
        },
        // Author: Rayan Abdelmeguid
        removeSession(index)
        {
            const history = this.displayed.play_history.filter(
                (session, i) => i !== index
            );

            this.requestChange(history, 'play_history');
        }
    },
    // Author: Mathias Aubry
    computed: {
        statusLabel()
        {
            return { to_play: "To play", played: "Played", loaned: "Loaned" }[this.displayed.status] ?? "-";
        },
        categoryLabel()
        {
            return { solo: "Solo", friends: "Friends", party: "Party", family: "Family" }[this.displayed.category] ?? "No category";
        }
    },
    // Author: Hadrien Chenal (play_history watcher: Rayan Abdelmeguid)
    watch: {
        'game.plays_count'(value) {
            this.displayed.plays_count = value;
        },
        'game.total_playing_seconds'(value) {
            this.displayed.total_playing_seconds = value;
        },
        'game.play_history'(value) {
            if (!Object.hasOwn(this.waiting, 'play_history')) {
                this.displayed.play_history = value ?? [];
            }
            this.confirmed.play_history = value ?? [];
        },
    },
    // Author: Mathias Aubry (play-stat fields: Hadrien Chenal; comment, play_history, profileId: Rayan Abdelmeguid)
    data() 
    {
        return {
            profileId: localStorage.getItem(
                "gamehub_active_profile"
            ) || "default",
            displayed: {
            status: this.game.status,
            my_rating: this.game.my_rating,
            preferred_group_size: this.game.preferred_group_size,
            category: this.game.category,
            comment: this.game.comment ?? '',
            plays_count: this.game.plays_count,
            total_playing_seconds: this.game.total_playing_seconds,
            play_history: this.game.play_history ?? [],
            },
            confirmed: { 
                status: this.game.status, 
                my_rating : this.game.my_rating, 
                preferred_group_size: this.game.preferred_group_size, 
                category: this.game.category,
                plays_count: this.game.plays_count,
                total_playing_seconds: this.game.total_playing_seconds,
                comment: this.game.comment ?? '',
                play_history: this.game.play_history ?? [],
            },
            errors: { 
                status: null, 
                my_rating: null, 
                preferred_group_size: null, 
                category: null,
                comment: null,
                plays_count: null,
                total_playing_seconds: null,
                play_history: null,
            },
            waiting: {},
            busy: false,
            available: true,
        };
    },
    
    // Template - Author: Mathias Aubry (play statistics: Hadrien Chenal; comment and play history: Rayan Abdelmeguid)
    template:
        `
            <details class="entry-editor" v-if="available">
                <summary>
                    Game Details
                    <span class="entry-summary">
                        {{ statusLabel }} · {{categoryLabel}} · {{ displayed.my_rating ? displayed.my_rating + '★' : 'unrated' }} · {{ displayed.plays_count }} {{ displayed.plays_count === 1 ? "play" : "plays" }} 
                    </span>
                </summary>

                <div class="entry-editor-body">
                <div class="play-stats">
                    <span>
                        {{ displayed.plays_count }} {{ displayed.plays_count === 1 ? "play" : "plays" }} ·
                        {{ Math.round(displayed.total_playing_seconds / 60) }} min total
                        <span v-if="game.playing_since"> · In progress</span>
                    </span>
                    <button class="secondary stat-reset" type="button"
                            :disabled="displayed.plays_count === 0 && displayed.total_playing_seconds === 0"
                            @click="resetPlayStats">Reset time stats</button>
                </div>

                <div class="editor-field">
                    <label>Status
                        <select :value ="displayed.status" @change="setStatus($event.target.value)">
                            <option value="to_play">To Play</option>
                            <option value="played">Played</option>
                            <option value="loaned">Loaned</option>
                        </select>
                    </label>
                    <small class="field-error" v-if="errors.status">{{ errors.status }}</small>
                </div>

                <div class="editor-field">
                    <label>Category
                        <select :value="displayed.category ?? ''" @change="setCategory($event.target.value)">
                            <option value="" :disabled="true">Choose a category...</option>
                            <option value="solo">Solo</option>
                            <option value="friends">Friends</option>
                            <option value="party">Party</option>
                            <option value="family">Family</option>
                        </select>
                    </label>
                    <small class="field-error" v-if="errors.category">{{ errors.category }}</small>
                </div>

                <div class="editor-field">
                    <div class="rating">My rating
                        <span class="rating-stars">
                            <span v-for="n in 5" :key="n"
                                class="star" @click="setRating(n)"
                                :class="{ on: n <= (displayed.my_rating ?? 0) }"> ★ </span>
                        </span>
                    </div>
                    <small class="field-error" v-if="errors.my_rating">{{ errors.my_rating }}</small>
                </div>

                <div class="editor-field">
                    <div class="group-size">Preferred group size
                        <button :disabled="displayed.preferred_group_size === null || game.min_players >= displayed.preferred_group_size" @click="onMinusClick"> - </button>
                        <span>{{ displayed.preferred_group_size ?? '-'}}</span>
                        <button :disabled="displayed.preferred_group_size !== null && game.max_players <= displayed.preferred_group_size" @click="onPlusClick"> + </button>
                    </div>
                    <small class="field-error" v-if="errors.preferred_group_size">{{ errors.preferred_group_size }}</small>
                </div>
                
                
                <div class="editor-field">
                    <div class="stat-adjuster">
                        <span>Times played</span>
                        <button type="button" aria-label="Decrease times played"
                                :disabled="displayed.plays_count <= 0"
                                @click="adjustPlayStat('plays_count', -1)">−</button>
                        <output>{{ displayed.plays_count }}</output>
                        <button type="button" aria-label="Increase times played"
                                @click="adjustPlayStat('plays_count', 1)">+</button>
                    </div>
                    <small class="field-error time-stat-error" v-if="errors.plays_count">{{ errors.plays_count }}</small>
                </div>
                <div class="editor-field">
                    <div class="stat-adjuster">
                        <span>Total playing time (min)</span>
                        <button type="button" aria-label="Decrease playing time by 5 minutes"
                                :disabled="displayed.total_playing_seconds <= 0"
                                @click="adjustPlayStat('total_playing_seconds', -300)">− 5</button>
                        <output>{{ Math.round(displayed.total_playing_seconds / 60) }}</output>
                        <button type="button" aria-label="Increase playing time by 5 minutes"
                                @click="adjustPlayStat('total_playing_seconds', 300)">+ 5</button>
                    </div>

                    <small class="field-error time-stat-error" v-if="errors.total_playing_seconds">{{ errors.total_playing_seconds }}</small>
                </div>
                <div class="editor-field">
                    <label>Comment
                        <textarea
                            rows="4"
                            placeholder="Write your personal comment..."
                            :value="displayed.comment"
                            @input="setComment($event.target.value)">
                        </textarea>
                    </label>

                    <small class="field-error" v-if="errors.comment">
                        {{ errors.comment }}
                    </small>
                </div>

                <div class="editor-field">
                    <div class="play-history">
                        <strong>Last game played</strong>

                        <p v-if="!displayed.play_history.length">
                            No sessions recorded yet.
                        </p>

                        <div v-for="session in displayed.play_history.slice(-1)"
                            :key="displayed.play_history.length - 1"
                            class="play-session">

                            <strong>
                                {{ formatSessionDate(session.date) }}
                            </strong>

                            <div>
                                Duration:
                                {{ Math.round(session.duration_seconds / 60) }} min
                            </div>

                            <div>
                                Players: {{ session.players ?? '-' }}
                            </div>

                            <label>Winner
                                <input type="text"
                                    placeholder="Winner's name"
                                    :value="session.winner"
                                    @input="setWinner(displayed.play_history.length - 1, $event.target.value)">
                            </label>

                            <button type="button"
                                    class="secondary"
                                    @click="removeSession(displayed.play_history.length - 1)">
                                Delete session
                            </button>
                        </div>

                        <small class="field-error" v-if="errors.play_history">
                            {{ errors.play_history }}
                        </small>
                    </div>
                </div>

                </div>

            </details>

        `
};