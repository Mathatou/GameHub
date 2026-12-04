import { updateEntry } from "./api.js";

export const EntryEditor =
{
    props: ["game"],
    methods:
    {
        async sendChanges(value, field)
        {
            const acceptedFields = [
                'status', 'my_rating', 'preferred_group_size', 'category',
                'plays_count', 'total_playing_seconds'
            ];
            const changes = field ? { [field]: value } : value;
            const fields = Object.keys(changes);
            if (fields.some((changedField) => !acceptedFields.includes(changedField)))
            {
                console.error(`Invalid field "${field}" is of type ${typeof value}.`);
                return;
            }
            if (fields.every((changedField) =>
                changes[changedField] === this.displayed[changedField])) return;
            Object.assign(this.displayed, changes);

            const receipt = await updateEntry(this.game.id, changes);
            if (receipt.ok) {
                Object.assign(this.game, receipt.data);
                Object.assign(this.displayed, receipt.data);
            } else {
                for (const changedField of fields) {
                    this.displayed[changedField] = this.game[changedField];
                }
            }
            console.log(`Updated ${fields.join(", ")} for ${this.game.name}, receipt: ${JSON.stringify(receipt)}`);
        },

        adjustPlayStat(field, amount)
        {
            this.sendChanges(
                Math.max(0, this.displayed[field] + amount),
                field
            );
        },

        resetPlayStats()
        {
            this.sendChanges({
                plays_count: 0,
                total_playing_seconds: 0,
            });
        },

        onMinusClick() 
        {
            const current = this.displayed.preferred_group_size;

            if (current === null)return;

            if (current >= this.game.min_players) 
                this.sendChanges(current - 1,"preferred_group_size");
        
        },
        onPlusClick() 
        {
            const current = this.displayed.preferred_group_size;

            if (current === null) {
                this.sendChanges(
                    this.game.min_players,
                    "preferred_group_size"
                );
                return;
            }

            if (current < this.game.max_players)
                this.sendChanges(current + 1,"preferred_group_size" );
        },
        
        setRating(n) 
        {
            this.sendChanges(n, 'my_rating');
        },
        setStatus(s)
        {
            this.sendChanges(s, 'status');
        },
        setCategory(c)
        {
            this.sendChanges(c, 'category');
        },
    },
    watch: {
        'game.plays_count'(value) {
            this.displayed.plays_count = value;
        },
        'game.total_playing_seconds'(value) {
            this.displayed.total_playing_seconds = value;
        },
    },
    data() 
    {
        return {
            displayed: {
            status: this.game.status,
            my_rating: this.game.my_rating,
            preferred_group_size: this.game.preferred_group_size,
            category: this.game.category,
            plays_count: this.game.plays_count,
            total_playing_seconds: this.game.total_playing_seconds,
            },
            confirmed: { 
                status: this.game.status, 
                my_rating : this.game.my_rating, 
                preferred_group_size: this.game.preferred_group_size, 
                category: this.game.category 
            },
            errors: { 
                status: null, 
                my_rating: null, 
                preferred_group_size: null, 
                category: null 
            },
        };
    },
    
    template:
        `
            <div class="entry-editor">
                <div class="play-stats">
                    <span>
                        {{ game.plays_count }} {{ game.plays_count === 1 ? "play" : "plays" }} ·
                        {{ Math.round(game.total_playing_seconds / 60) }} min total
                        <span v-if="game.playing_since"> · In progress</span>
                    </span>
                    <button class="secondary stat-reset" type="button"
                            :disabled="displayed.plays_count === 0 && displayed.total_playing_seconds === 0"
                            @click="resetPlayStats">Reset time stats</button>
                </div>

                <label>Status
                    <select :value ="displayed.status" @change="setStatus($event.target.value)">
                        <option value="to_play">To Play</option> 
                        <option value="played">Played</option>
                        <option value="loaned">Loaned</option>
                    </select>
                </label>

                <label>Category
                    <select :value="displayed.category ?? ''" @change="setCategory($event.target.value)">
                        <option value="" :disabled="true">Choose a category...</option>
                        <option value="solo">Solo</option> 
                        <option value="friends">Friends</option>
                        <option value="party">Party</option>
                        <option value="family">Family</option>
                    </select>
                </label>

                <div class="rating">My rating
                    <span class="rating-stars">
                        <span v-for="n in 5" :key="n"
                            class="star" @click="setRating(n)"
                            :class="{ on: n <= (displayed.my_rating ?? 0) }"> ★ </span>
                    </span>
                </div>

                <div class="group-size">Preferred group size
                    <button :disabled="displayed.preferred_group_size === null || game.min_players >= displayed.preferred_group_size" @click="onMinusClick"> - </button>
                    <span>{{ displayed.preferred_group_size ?? '---'}}</span>
                    <button :disabled="displayed.preferred_group_size !== null && game.max_players <= displayed.preferred_group_size" @click="onPlusClick"> + </button>
                </div>

                <div class="stat-adjuster">
                    <span>Times played</span>
                    <button type="button" aria-label="Decrease times played"
                            :disabled="displayed.plays_count <= 0"
                            @click="adjustPlayStat('plays_count', -1)">−</button>
                    <output>{{ displayed.plays_count }}</output>
                    <button type="button" aria-label="Increase times played"
                            @click="adjustPlayStat('plays_count', 1)">+</button>
                </div>

                <div class="stat-adjuster">
                    <span>Total playing time (min)</span>
                    <button type="button" aria-label="Decrease playing time by 5 minutes"
                            :disabled="displayed.total_playing_seconds <= 0"
                            @click="adjustPlayStat('total_playing_seconds', -300)">− 5</button>
                    <output>{{ Math.round(displayed.total_playing_seconds / 60) }}</output>
                    <button type="button" aria-label="Increase playing time by 5 minutes"
                            @click="adjustPlayStat('total_playing_seconds', 300)">+ 5</button>
                </div>

            </div>

        `
};