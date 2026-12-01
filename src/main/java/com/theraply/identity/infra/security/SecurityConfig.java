package com.theraply.identity.infra.security;

import com.theraply.identity.UserStatus;
import com.theraply.identity.infra.UserRepository;
import com.theraply.identity.infra.jwt.JwtKeySource;
import com.theraply.identity.infra.jwt.JwtProperties;
import com.theraply.shared.error.ProblemFactory;
import com.theraply.shared.security.CorsProperties;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.security.Role;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.header.writers.DelegatingRequestMatcherHeaderWriter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.NegatedRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.servlet.LocaleResolver;
import tools.jackson.databind.ObjectMapper;

/**
 * Stateless resource-server security baseline (ADR-0004).
 *
 * <p>CSRF protection is disabled on purpose: the API authenticates with a bearer token in the
 * {@code Authorization} header and never with cookies, so browsers cannot be tricked into sending
 * credentials cross-site. Authorization is per endpoint through {@code @PreAuthorize} (N1); the
 * chain only guarantees that everything not explicitly public requires authentication.
 */
@Configuration(proxyBeanMethods = false)
@EnableMethodSecurity
class SecurityConfig {

  private static final String CSP_API = "default-src 'none'; frame-ancestors 'none'";

  @Bean
  SecurityFilterChain securityFilterChain(
      HttpSecurity http,
      JwtAuthenticationConverter jwtAuthenticationConverter,
      AuthenticationEntryPoint entryPoint,
      AccessDeniedHandler accessDeniedHandler,
      com.theraply.shared.config.DemoProperties demo)
      throws Exception {

    // Swagger UI needs inline scripts and styles, so the strict API CSP skips it.
    OrRequestMatcher docs =
        new OrRequestMatcher(
            PathPatternRequestMatcher.pathPattern("/swagger-ui/**"),
            PathPatternRequestMatcher.pathPattern("/swagger-ui.html"));

    http.csrf(AbstractHttpConfigurer::disable)
        // Uses the bean named "corsConfigurationSource" defined below.
        .cors(Customizer.withDefaults())
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .httpBasic(AbstractHttpConfigurer::disable)
        .formLogin(AbstractHttpConfigurer::disable)
        .logout(AbstractHttpConfigurer::disable)
        .headers(
            headers ->
                headers
                    .frameOptions(frame -> frame.deny())
                    .referrerPolicy(r -> r.policy(ReferrerPolicy.NO_REFERRER))
                    .httpStrictTransportSecurity(
                        hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31536000))
                    .addHeaderWriter(
                        new DelegatingRequestMatcherHeaderWriter(
                            new NegatedRequestMatcher(docs),
                            new StaticHeadersWriter("Content-Security-Policy", CSP_API)))
                    .addHeaderWriter(
                        new StaticHeadersWriter(
                            "Permissions-Policy", "geolocation=(), microphone=(), camera=()")))
        .authorizeHttpRequests(
            auth ->
                auth.requestMatchers("/actuator/health", "/actuator/health/**")
                    .permitAll()
                    // Endpoints that must work before the caller has a token. Each handler also
                    // carries @PublicEndpoint, and AuthorizationMatrixTest proves they stay open.
                    .requestMatchers(
                        "/api/v1/auth/register",
                        "/api/v1/auth/login",
                        "/api/v1/auth/oauth/*",
                        "/api/v1/auth/refresh",
                        "/api/v1/auth/logout",
                        // Neutral reference data: controlled vocabularies with translated labels.
                        "/api/v1/reference",
                        "/api/v1/reference/*",
                        // Calendar subscription: a calendar client cannot send a bearer token, so
                        // the random token in the URL is the credential. The feed deliberately
                        // carries no names and no clinical detail (section 5.6).
                        "/api/v1/calendar/*.ics",
                        // Payment gateways cannot present a bearer token. Replay-safe by event id;
                        // a real provider signs its callbacks — TODO(phase-11) verify signatures.
                        "/api/v1/billing/webhooks/*",
                        // Crisis resources must reach someone who is not signed in (section 6.4).
                        "/api/v1/safety/resources",
                        // The WebSocket handshake. A browser cannot put a bearer token on it, so
                        // the token travels on the STOMP CONNECT frame instead, where
                        // StompAuthChannelInterceptor verifies it and authorises every SUBSCRIBE.
                        // Nothing can be read before that, and nothing is ever published here.
                        "/ws")
                    .permitAll()
                    // Demo utilities are open, and exist at all, only while demo seeding is on —
                    // a setting production refuses to start with. In any other profile these
                    // paths have no handler and no permit rule.
                    .requestMatchers(
                        demo.seedingEnabled() ? new String[] {"/api/v1/demo/**"} : new String[0])
                    .permitAll()
                    .requestMatchers(
                        "/v3/api-docs", "/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html")
                    .permitAll()
                    .requestMatchers("/actuator/**")
                    .hasRole(Role.ADMIN.name())
                    .anyRequest()
                    .authenticated())
        .oauth2ResourceServer(
            oauth ->
                oauth
                    .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter))
                    .authenticationEntryPoint(entryPoint)
                    .accessDeniedHandler(accessDeniedHandler))
        .exceptionHandling(
            ex -> ex.authenticationEntryPoint(entryPoint).accessDeniedHandler(accessDeniedHandler));
    return http.build();
  }

  @Bean
  JwtDecoder jwtDecoder(JwtKeySource keys, JwtProperties properties, UserRepository users) {
    NimbusJwtDecoder decoder = NimbusJwtDecoder.withPublicKey(keys.publicKey()).build();
    OAuth2TokenValidator<Jwt> validator =
        new DelegatingOAuth2TokenValidator<>(
            JwtValidators.createDefaultWithIssuer(properties.issuer()), accountStatus(users));
    decoder.setJwtValidator(validator);
    return decoder;
  }

  /**
   * An access token is stateless, but an erased account must stop working at once, not when the
   * token expires (N12): nothing may be written for someone who asked to be forgotten. The status
   * is read on every request. Suspension keeps its documented window (RUNBOOK). A subject with no
   * account is left to the other checks — only our key can sign one.
   */
  private static OAuth2TokenValidator<Jwt> accountStatus(UserRepository users) {
    OAuth2TokenValidatorResult revoked =
        OAuth2TokenValidatorResult.failure(
            new OAuth2Error("invalid_token", "The account can no longer be used", null));
    return jwt -> {
      UUID userId;
      try {
        userId = UUID.fromString(jwt.getSubject());
      } catch (IllegalArgumentException | NullPointerException e) {
        return revoked;
      }
      return users
          .findStatusById(userId)
          .filter(status -> status == UserStatus.DELETED)
          .map(status -> revoked)
          .orElse(OAuth2TokenValidatorResult.success());
    };
  }

  @Bean
  JwtAuthenticationConverter jwtAuthenticationConverter() {
    JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
    converter.setJwtGrantedAuthoritiesConverter(
        jwt -> {
          String role = jwt.getClaimAsString(CurrentUser.ROLE_CLAIM);
          if (role == null) {
            return List.<GrantedAuthority>of();
          }
          try {
            return List.<GrantedAuthority>of(
                new SimpleGrantedAuthority(Role.valueOf(role).authority()));
          } catch (IllegalArgumentException e) {
            return List.<GrantedAuthority>of();
          }
        });
    return converter;
  }

  @Bean
  AuthenticationEntryPoint problemAuthenticationEntryPoint(
      ProblemFactory problems, LocaleResolver locales, ObjectMapper mapper) {
    return (request, response, ex) -> {
      response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
      write(
          response,
          mapper,
          problems.create(
              HttpStatus.UNAUTHORIZED, "unauthenticated", locales.resolveLocale(request)));
    };
  }

  @Bean
  AccessDeniedHandler problemAccessDeniedHandler(
      ProblemFactory problems, LocaleResolver locales, ObjectMapper mapper) {
    return (request, response, ex) ->
        write(
            response,
            mapper,
            problems.create(HttpStatus.FORBIDDEN, "forbidden", locales.resolveLocale(request)));
  }

  @Bean
  CorsConfigurationSource corsConfigurationSource(CorsProperties properties) {
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    if (properties.allowedOrigins().isEmpty()) {
      return source; // no registered configuration: cross-origin requests are rejected
    }
    CorsConfiguration config = new CorsConfiguration();
    config.setAllowedOrigins(properties.allowedOrigins());
    config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
    config.setAllowedHeaders(
        List.of(
            "Authorization",
            "Content-Type",
            "Accept-Language",
            "Idempotency-Key",
            "X-Correlation-Id"));
    config.setExposedHeaders(List.of("X-Correlation-Id"));
    config.setAllowCredentials(false);
    config.setMaxAge(3600L);
    source.registerCorsConfiguration("/api/**", config);
    return source;
  }

  private static void write(
      HttpServletResponse response, ObjectMapper mapper, ProblemDetail problem) throws IOException {
    response.setStatus(problem.getStatus());
    response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
    response.setCharacterEncoding("UTF-8");
    response.getWriter().write(mapper.writeValueAsString(problem));
  }
}
