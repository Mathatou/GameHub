export const ProfileSelector = {
    emits: ["profile-changed"],

    data() {
        return {
            profiles: [
                { id: "default", name: "Player 1" }
            ],
            activeProfile: "default",
            editingProfile: null
        };
    },

    mounted() {
        const savedProfiles = localStorage.getItem(
            "gamehub_profiles"
        );

        if (savedProfiles) {
            this.profiles = JSON.parse(savedProfiles);
        }

        const savedActive = localStorage.getItem(
            "gamehub_active_profile"
        );

        if (this.profiles.some(p => p.id === savedActive)) {
            this.activeProfile = savedActive;
        }
    },

    methods: {
        saveProfiles() {
            localStorage.setItem(
                "gamehub_profiles",
                JSON.stringify(this.profiles)
            );

            localStorage.setItem(
                "gamehub_active_profile",
                this.activeProfile
            );
        },

        selectProfile(id) {
            if (this.activeProfile === id) return;

            this.activeProfile = id;
            this.saveProfiles();

            this.$emit("profile-changed", id);
        },

        addProfile() {
            const profile = {
                id: crypto.randomUUID(),
                name: ""
            };

            this.profiles.push(profile);

            this.selectProfile(profile.id);
            this.startRename(profile);
        },

        startRename(profile) {
            this.editingProfile = profile.id;

            this.$nextTick(() => {
                const input = this.$el.querySelector(
                    ".profile-name-input"
                );

                if (input) {
                    input.focus();
                    input.select();
                }
            });
        },

        renameProfile(profile, value) {
            profile.name = value;
            this.saveProfiles();
        },

        finishRename(profile) {
            if (!profile.name.trim()) {
                profile.name = "New profile";
            }

            this.editingProfile = null;
            this.saveProfiles();
        },

        removeProfile(id) {
            if (id === "default") return;

            this.profiles = this.profiles.filter(
                profile => profile.id !== id
            );

            if (this.activeProfile === id) {
                this.selectProfile("default");
            } else {
                this.saveProfiles();
            }
        }
    },

    template: `
        <aside class="profile-sidebar">
            <h3>Profiles</h3>

            <div
                v-for="profile in profiles"
                :key="profile.id"
                class="profile-row"
            >
                <div class="profile-controls">

                    <input
                        v-if="editingProfile === profile.id"
                        class="profile-name-input"
                        type="text"
                        :value="profile.name"
                        placeholder="Profile name"
                        @input="renameProfile(profile, $event.target.value)"
                        @blur="finishRename(profile)"
                        @keyup.enter="$event.target.blur()"
                    />

                    <button
                        v-else
                        class="profile-item"
                        :class="{
                            active: activeProfile === profile.id
                        }"
                        @click="selectProfile(profile.id)"
                    >
                        {{ profile.name }}
                    </button>

                    <button
                        class="profile-edit"
                        title="Rename profile"
                        aria-label="Rename profile"
                        @click="startRename(profile)"
                    >
                        ✎
                    </button>

                    <button
                        v-if="profile.id !== 'default'"
                        class="profile-delete"
                        title="Delete profile"
                        aria-label="Delete profile"
                        @click="removeProfile(profile.id)"
                    >
                        ×
                    </button>

                </div>
            </div>

            <button
                class="profile-add"
                @click="addProfile"
            >
                + Add profile
            </button>
        </aside>
    `
};