/*
 * GameHub - frontend/ProfileSelector.js
 * Vue component: sidebar to create, rename, delete and switch user profiles.
 * Author: Rayan Abdelmeguid
 */
import { notify } from "./notifications.js";
import { createProfile, deleteProfile, getLibrary  } from "./api.js";
export const ProfileSelector = {
    emits: ["profile-changed"],

    data() {
        return {
            profiles: [
                { id: "default", name: "Player 1" }
            ],
            activeProfile: "default",
            profileBusy: false,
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

        async addProfile() {
            if (this.profileBusy) return;

            this.profileBusy = true;

            try {
                const profile = {
                    id: crypto.randomUUID(),
                    name: this.getAvailableName()
                };

                const receipt = await createProfile(profile.id);

                if (!receipt.ok) {
                    notify(
                        "Unable to create profile. Server unavailable or request failed.",
                        "error"
                    );
                    return;
                }

                this.profiles.push(profile);
                this.selectProfile(profile.id);
                this.profileBusy = false;
                await this.startRename(profile);

            } finally {
                this.profileBusy = false;
            }
        },

        async startRename(profile) {
            if (this.profileBusy) return;

            this.profileBusy = true;

            try {
                const receipt = await getLibrary();

                if (!receipt.ok) {
                    notify(
                        "Unable to rename profile. Server unavailable.",
                        "error"
                    );
                    return;
                }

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

            } finally {
                this.profileBusy = false;
            }
        },

        renameProfile(profile, value) {
            if (this.isNameTaken(value, profile.id)) {
                notify(
                    "A profile with this name already exists.",
                    "error"
                );
                return;
            }

            profile.name = value;

            if (value.trim()) {
                this.saveProfiles();
            }
        },

        isNameTaken(name, id) {
            return this.profiles.some(profile =>
                profile.id !== id &&
                profile.name.trim().toLowerCase() ===
                name.trim().toLowerCase()
            );
        },

        getAvailableName() {
            let number = 1;

            while (this.isNameTaken(`Player ${number}`, null)) {
                number++;
            }

            return `Player ${number}`;
        },

        finishRename(profile) {
            const name = profile.name.trim();

            if (!name || this.isNameTaken(name, profile.id)) {
                profile.name = this.getAvailableName();
            } else {
                profile.name = name;
            }

            this.editingProfile = null;
            this.saveProfiles();
        },

        async removeProfile(id) {
            if (id === "default" || this.profileBusy) return;

            this.profileBusy = true;

            try {
                const receipt = await deleteProfile(id);

                if (!receipt.ok) {
                    notify(
                        "Unable to delete profile. Server unavailable or request failed.",
                        "error"
                    );
                    return;
                }

                this.profiles = this.profiles.filter(
                    profile => profile.id !== id
                );

                if (this.activeProfile === id) {
                    this.selectProfile("default");
                } else {
                    this.saveProfiles();
                }

                notify("Profile deleted successfully.", "success");

            } finally {
                this.profileBusy = false;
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
                        :disabled="profileBusy"
                        title="Rename profile"
                        aria-label="Rename profile"
                        @click="startRename(profile)"
                    >
                        ✎
                    </button>

                    <button
                        v-if="profile.id !== 'default'"
                        class="profile-delete"
                        :disabled="profileBusy"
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
                :disabled="profileBusy"
                @click="addProfile"
            >
                + Add profile
            </button>
        </aside>
    `
};