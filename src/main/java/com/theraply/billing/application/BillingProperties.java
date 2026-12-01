package com.theraply.billing.application;

import com.theraply.billing.Feature;
import java.util.LinkedHashSet;
import java.util.Set;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * What entitlement does in the absence of a paid plan (section 5.14).
 *
 * <p>The business model is undecided, so the baseline is configuration rather than a decision baked
 * into code. Today it grants everything a person needs to be in therapy — reaching their therapist
 * and managing their own care — and withholds only the paid extras. Narrowing it later is a
 * property change, and doing so is a product decision, not an engineering one ({@code
 * docs/OPEN_QUESTIONS.md} #20).
 *
 * @param baselineFeatures granted to every authenticated user with no subscription at all
 * @param failOpenFeatures granted when the entitlement lookup itself fails
 */
@ConfigurationProperties("theraply.billing")
public record BillingProperties(Set<Feature> baselineFeatures, Set<Feature> failOpenFeatures) {

  public BillingProperties {
    baselineFeatures =
        baselineFeatures == null || baselineFeatures.isEmpty()
            ? Set.of(Feature.MESSAGING, Feature.SESSIONS, Feature.SELF_CARE)
            : new LinkedHashSet<>(baselineFeatures);

    // N13, read strictly: a bug in billing must never be the reason someone cannot reach their
    // therapist. If the lookup throws, human contact still works and the paid extras do not.
    failOpenFeatures =
        failOpenFeatures == null || failOpenFeatures.isEmpty()
            ? Set.of(Feature.MESSAGING, Feature.SESSIONS)
            : new LinkedHashSet<>(failOpenFeatures);
  }
}
