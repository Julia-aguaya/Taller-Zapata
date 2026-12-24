package com.tallerzapata.backend.api.insurance;

/** Null leaves a note unchanged; an empty string explicitly clears it. */
public record CaseLegalNotesUpdateRequest(String observations, String closingNotes) {
}
