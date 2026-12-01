package com.theraply.shared.i18n;

import java.util.List;
import java.util.Locale;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

/**
 * API messages are resolved from the {@code Accept-Language} header. Supported languages: English
 * (default) and French. Arabic is out of scope for now (decided in Phase 0).
 */
@Configuration(proxyBeanMethods = false)
class I18nConfig {

  static final Locale DEFAULT = Locale.ENGLISH;
  static final List<Locale> SUPPORTED = List.of(Locale.ENGLISH, Locale.FRENCH);

  @Bean
  LocaleResolver localeResolver() {
    AcceptHeaderLocaleResolver resolver = new AcceptHeaderLocaleResolver();
    resolver.setDefaultLocale(DEFAULT);
    resolver.setSupportedLocales(SUPPORTED);
    return resolver;
  }
}
