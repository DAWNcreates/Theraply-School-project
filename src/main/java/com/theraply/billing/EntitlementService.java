package com.theraply.billing;

import java.util.Set;
import java.util.UUID;

/**
 * Whether a user may use a feature (section 5.14). Consulted by messaging, sessions, AI and
 * content.
 *
 * <p>Deliberately the only billing concept the rest of the application knows about. Nothing outside
 * this module asks about plans, subscriptions or payments — they ask whether someone may do a
 * thing, and the answer can change shape as the business model settles without touching a single
 * caller.
 *
 * <p>N13 applies here with a twist worth stating plainly: <strong>a billing problem must never
 * block a human being from reaching their therapist.</strong> Whether an expired card silences
 * messaging is a product decision, but an <em>error</em> in this service must not, so
 * implementations fail open for human contact and closed for paid extras.
 */
public interface EntitlementService {

  /** True when this user may use the feature right now. */
  boolean canUse(UUID userId, Feature feature);

  /** Everything this user is currently entitled to, for a client to render its navigation. */
  Set<Feature> featuresOf(UUID userId);

  /**
   * Refuses unless the user is entitled.
   *
   * @throws com.theraply.shared.error.ApiException 402 when they are not
   */
  void require(UUID userId, Feature feature);
}
