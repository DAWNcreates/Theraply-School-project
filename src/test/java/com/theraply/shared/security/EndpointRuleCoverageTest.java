package com.theraply.shared.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.security.access.prepost.PostAuthorize;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * N1: every controller endpoint must declare an authorization rule ({@code @PreAuthorize}) or be
 * explicitly public ({@code @PublicEndpoint}). A new endpoint without either fails the build.
 */
class EndpointRuleCoverageTest {

  /** Returns the endpoint methods of {@code controller} that have no authorization declaration. */
  static List<String> endpointsWithoutRule(Class<?> controller) {
    boolean classLevelRule = hasRule(controller);
    List<String> missing = new ArrayList<>();
    for (Method method : controller.getDeclaredMethods()) {
      if (AnnotatedElementUtils.hasAnnotation(method, RequestMapping.class)
          && !classLevelRule
          && !hasRule(method)) {
        missing.add(controller.getSimpleName() + "#" + method.getName());
      }
    }
    return missing;
  }

  private static boolean hasRule(java.lang.reflect.AnnotatedElement element) {
    return AnnotatedElementUtils.hasAnnotation(element, PreAuthorize.class)
        || AnnotatedElementUtils.hasAnnotation(element, PostAuthorize.class)
        || AnnotatedElementUtils.hasAnnotation(element, PublicEndpoint.class);
  }

  @Test
  void everyControllerEndpointDeclaresAnAuthorizationRule() throws ClassNotFoundException {
    ClassPathScanningCandidateComponentProvider scanner =
        new ClassPathScanningCandidateComponentProvider(false);
    scanner.addIncludeFilter(new AnnotationTypeFilter(RestController.class));
    scanner.addIncludeFilter(new AnnotationTypeFilter(Controller.class));

    List<String> missing = new ArrayList<>();
    for (BeanDefinition definition : scanner.findCandidateComponents("com.theraply")) {
      missing.addAll(endpointsWithoutRule(Class.forName(definition.getBeanClassName())));
    }

    assertThat(missing).as("endpoints without @PreAuthorize or @PublicEndpoint").isEmpty();
  }

  // --- the detector itself must catch a missing rule ---

  static class RuleOnMethod {
    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    void guarded() {}

    @GetMapping
    @PublicEndpoint("health-style probe")
    void open() {}
  }

  static class NoRule {
    @GetMapping
    void forgotten() {}
  }

  @PreAuthorize("isAuthenticated()")
  static class RuleOnClass {
    @GetMapping
    void covered() {}
  }

  @Test
  void theDetectorRecognisesRulesAndFlagsMissingOnes() {
    assertThat(endpointsWithoutRule(RuleOnMethod.class)).isEmpty();
    assertThat(endpointsWithoutRule(RuleOnClass.class)).isEmpty();
    assertThat(endpointsWithoutRule(NoRule.class)).containsExactly("NoRule#forgotten");
  }
}
