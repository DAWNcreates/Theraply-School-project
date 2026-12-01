package com.theraply.sessions.domain;

import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Duration;
import java.util.UUID;

/**
 * Creates rooms and issues join tokens for live sessions (section 5.8).
 *
 * <p>Media never passes through this backend. The port hands out an opaque room reference and a
 * short-lived token, and the clients connect to the provider directly.
 *
 * <p>There is deliberately no recording or transcription method here, and adding one is not a small
 * change: recording a therapy session has consent and legal implications the brief puts out of
 * scope. The absence is the design.
 */
public interface VideoPort {

  /** A room, and the credential for one participant to enter it. */
  record JoinTicket(String roomRef, String token, Duration validFor) {

    /** Never print the token: it is a bearer credential for a live therapy room (N7). */
    @Override
    public String toString() {
      return "JoinTicket[roomRef=" + roomRef + ", validFor=" + validFor + "]";
    }
  }

  /**
   * Creates the room for a session.
   *
   * @param mode audio-only reuses a video room with video disabled (section 5.8)
   */
  String createRoom(UUID sessionId, SessionFormat mode);

  /**
   * Issues a join credential scoped to one participant of one room.
   *
   * <p>Scoping is the point: a token must not work for a different room or a different person, and
   * it must expire, so a token copied out of a browser is useless shortly afterwards.
   */
  JoinTicket issueJoinToken(String roomRef, UUID sessionId, UUID participantId);

  /** Releases the room once the session is over. */
  void closeRoom(String roomRef);
}
