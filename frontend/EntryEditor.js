import { updateEntry } from "./api.js";

export const EntryEditor =
{
    props: ["game"],
    methods:
    {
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

        async sendChanges(value, field)
        {
            const acceptedFields = ['status', 'my_rating', 'preferred_group_size', 'category'];
            if (!acceptedFields.includes(field))
                {
                    console.error(`Invalid field "${field}" is of type ${typeof value}.`);
                    return;
                }
                if (value === this.displayed[field]) return;   // no-op rule
            this.errors[field] = null;
            this.displayed[field] = value;
            const changes = { [field]: value };

            const receipt = await updateEntry(this.game.id, changes);
            if(receipt.ok)
            {
                console.log(`receipt : ok `);
                for(const f of acceptedFields)
                {
                    this.confirmed[f] = receipt.data[f];
                    this.displayed[f] = this.confirmed[f];
                }
                this.errors[field] = null;
            }
            else
            {
                if(receipt.status === 404)
                {
                    this.errors[field] = `Game not found for ${this.game.name}.`;
                }
                else if(receipt.status === 422)
                {
                    this.errors[field] = this.getErrorMessage(receipt);
                }
                else
                {
                    this.errors[field] = this.getErrorMessage(receipt);
                    console.log(`Failed to update ${field} for ${this.game.name}, receipt: ${JSON.stringify(receipt)}`);
                }
                this.displayed[field] = this.confirmed[field];
                console.log(`Reverting ${field} for ${this.game.name} to ${this.confirmed[field]}`);
                console.log(`errors: ${JSON.stringify(this.errors)}`);
            }
            // console.log(`Updated ${field} for ${this.game.name} to ${value}, receipt: ${JSON.stringify(receipt)}`);
        },

        onMinusClick() 
        {
            const current = this.displayed.preferred_group_size;

            if (current === null)return;

            if (current > this.game.min_players) 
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
    data() 
    {
        return {
            displayed: {
            status: this.game.status,
            my_rating: this.game.my_rating,
            preferred_group_size: this.game.preferred_group_size,
            category: this.game.category,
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
                        <span>{{ displayed.preferred_group_size ?? '---'}}</span>
                        <button :disabled="displayed.preferred_group_size !== null && game.max_players <= displayed.preferred_group_size" @click="onPlusClick"> + </button>
                    </div>
                    <small class="field-error" v-if="errors.preferred_group_size">{{ errors.preferred_group_size }}</small>
                </div>
            </div>

        `
};