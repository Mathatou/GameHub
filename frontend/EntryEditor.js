export const EntryEditor =
{
    props: ["game"],
    methods:
    {
        onMinusClick() {
            if(this.displayed.preferred_group_size === null) return;
            if(this.displayed.preferred_group_size > this.game.min_players) 
            {
                this.displayed.preferred_group_size--;
            }
        },
        onPlusClick() {
            if(this.displayed.preferred_group_size === null)
            {
                this.displayed.preferred_group_size = this.game.min_players;
                return;
            }
            if(this.displayed.preferred_group_size < this.game.max_players) 
            {
                this.displayed.preferred_group_size++;
            }
        },
        setRating(n) 
        {
            if (n === this.displayed.my_rating) return;   // no-op rule
            this.displayed.my_rating = n;
        },
        setStatus(s)
        {
            if (s === this.displayed.status) return;   // no-op rule
            this.displayed.status = s;
        },
        setCategory(c)
        {
            if (c === this.displayed.category) return;   // no-op rule
            this.displayed.category = c;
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
            },
        };
    },
    template:
        `
            <div class="entry-editor">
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
                    <button :disabled="game.min_players >= displayed.preferred_group_size" @click="onMinusClick"> - </button>
                    <span>{{ displayed.preferred_group_size ?? '---'}}</span>
                    <button :disabled="game.max_players <= displayed.preferred_group_size" @click="onPlusClick"> + </button>
                </div>
            </div>

        `
};