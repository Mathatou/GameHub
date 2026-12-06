/*
 * GameHub - frontend/api.js
 * Client side of the HTTP API: every request returns a Receipt.
 * Authors: Mathias Aubry (Receipt, request helper, catalog and library calls),
 *          Hadrien Chenal (preferences and play calls), Rayan Abdelmeguid (profile header and profile calls)
 */
// Author: Mathias Aubry
/// A class representing the result of an HTTP request. 
// It includes the status code, response data, and any error message.
class Receipt {
    constructor(status, data = null, error = null) {
        this.status = status;
        this.ok = status !== null && status >= 200 && status < 300 && error === null;
        this.data = data;
        this.error = error;
    }
}

// Author: Mathias Aubry; X-Profile-ID header: Rayan Abdelmeguid
// Helper function
// For functions : addGameToLib, removeGameFromLib, getGame, getRandomGame, getLibrary, updateEntry, updatePreferences
// Makes an HTTP request to the specified URL with the given options and returns a Receipt object.
// If the request fails or the response is not valid JSON, the Receipt will contain an error message.
// The receipt is returned with the status code, data (if any), and error message (if any).
async function request(url, options = {}, profileId = null) {
    let response;

    const headers = new Headers(options.headers);

    headers.set(
        "X-Profile-ID",
        profileId ||
        localStorage.getItem("gamehub_active_profile") || "default"
    );

    try {
        response = await fetch(url, {
            ...options,
            headers
        });
    }
    catch (error) {
        return new Receipt(null, null, error.message);
    }

    let rawBody;

    try {
        rawBody = await response.text();
    }
    catch (error) {
        return new Receipt(response.status, null, "Unable to read response body");
    }

    // Parse JSON if possible, otherwise preserve text
    let data = null;

    if (rawBody !== null && rawBody !== "") {
        try {
            data = JSON.parse(rawBody);
        }
        catch {
            const errorMessage = response.ok
                ? "Response body is not valid JSON"
                : rawBody || response.statusText || "HTTP request failed";
            return new Receipt(response.status, null, errorMessage);
        }
    }

    // Create and return the receipt
    let errorMessage = null;

    if (!response.ok) {
        errorMessage = rawBody || response.statusText || "HTTP request failed";
        return new Receipt(response.status, data, errorMessage);
    }

    return new Receipt(response.status, data, errorMessage);
}

// Author: Mathias Aubry (profileId parameter: Rayan Abdelmeguid)
export function updateEntry(gameId,body, profileId = null)
{
    return request(`/library/${gameId}`, 
        { 
            method: "PATCH", 
            body: JSON.stringify(body), 
            headers: { "Content-Type": "application/json" }
            },
            profileId
        );
}

// Author: Hadrien Chenal
export function updatePreferences(gameId,body) 
{
    return request(`/games/${gameId}/preferences`, 
        {
            method: "PATCH",
            body: JSON.stringify(body),
            headers: { "Content-Type": "application/json" }
        });
}

// Author: Hadrien Chenal
export function toggleGamePlay(gameId) {
    return request(`/library/${gameId}/play`, { method: "POST" });
}

// Author: Mathias Aubry
export function addGameToLib(id) {
    return request(`/library/${id}`, { method: "POST" });
}

// Author: Mathias Aubry
export function removeGameFromLib(id) {
    return request(`/library/${id}`, { method: "DELETE" });
}

// Author: Mathias Aubry
export function getGame(params) {
    return request(`/games?${params}`);
}

// Author: Mathias Aubry
export function getRandomGame(params) {
    return request(`/games/random?${params}`);
}

// Author: Mathias Aubry
export function getLibrary() {
    return request("/library");
}

// Author: Rayan Abdelmeguid
export function createProfile(id) {
    return request(`/profiles/${id}`, {
        method: "POST"
    });
}

// Author: Rayan Abdelmeguid
export function deleteProfile(id) {
    return request(`/profiles/${id}`, {
        method: "DELETE"
    });
}