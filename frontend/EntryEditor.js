// Cases to consider when processing a response to a change request:
// The answer is a success, and nothing is waiting for that field.
// The answer is a success, but the user has already chosen a newer value for the same field (still in the queue).
// The answer is a success. The response is the full entry, so it also contains the other three fields. Should those update the confirmed values too? And should they move the displayed values?
// The answer is a failure, and the queue is empty.
// The answer is a failure, but a newer change for that field is waiting.
// The answer is a failure, and the waiting change is for a different field.

export const EntryEditor =
{
    props: ["game"],
    methods:
    {
        onMinusClick() {
            if(this.game.preferred_group_size === null) return;
            if(this.game.preferred_group_size > this.game.min_players) 
            {
                this.game.preferred_group_size--;
            }
        },
        onPlusClick() {
            if(this.game.preferred_group_size === null)
            {
                this.game.preferred_group_size = this.game.min_players;
                return;
            }
            if(this.game.preferred_group_size < this.game.max_players) 
            {
                this.game.preferred_group_size++;
            }
        },
    },
    template:
        `
            <div class="entry-editor">
                <label>Status
                    <select :value ="game.status">
                        <option value="to_play">To Play</option> 
                        <option value="played">Played</option>
                        <option value="loaned">Loaned</option>
                    </select>
                </label>

                <label>Category
                    <select :value="game.category ?? ''" >
                        <option value="" :disabled="true">Choose a category...</option>
                        <option value="solo">Solo</option> 
                        <option value="friends">Friends</option>
                        <option value="party">Party</option>
                        <option value="family">Family</option>
                    </select>
                </label>

                <div class="rating">My rating
                    <span v-for="n in 5" :key="n"
                        class="star"
                        :class="{ on: n <= (game.my_rating ?? 0) }"> ★ </span>
                </div>

                <div class="group-size">Preferred group size
                    <button :disabled="game_preferred_size === null || game.min_players >= game.preferred_group_size" @click="onMinusClick"> - </button>
                    <span>{{ game.preferred_group_size ?? '---'}}</span>
                    <button :disabled="game_preferred_size === null || game.max_players <= game.preferred_group_size" @click="onPlusClick"> + </button>
                </div>

                
                
            </div>

        `
};