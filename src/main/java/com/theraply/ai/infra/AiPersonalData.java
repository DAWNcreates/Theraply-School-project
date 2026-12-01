package com.theraply.ai.infra;

import com.theraply.ai.application.IndexingService;
import com.theraply.ai.application.SmartJournalService;
import com.theraply.shared.privacy.PersonalDataContributor;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the AI features derived from the person's writing (N12).
 *
 * <p>Export gives them the insights — the labels a model put on their entries are things said about
 * them, and they should be able to read them. The vectors are not exported: they are an unreadable
 * numeric encoding of text the person already has in full, so a file of floats would be noise
 * rather than disclosure. Erasure removes both, along with the settings and the usage counters.
 */
@Component
class AiPersonalData implements PersonalDataContributor {

  private final JournalInsightRepository insights;
  private final IndexingService indexing;
  private final SmartJournalService smartJournal;
  private final AiPatientSettingRepository settings;
  private final JdbcClient jdbc;

  AiPersonalData(
      JournalInsightRepository insights,
      IndexingService indexing,
      SmartJournalService smartJournal,
      AiPatientSettingRepository settings,
      JdbcClient jdbc) {
    this.insights = insights;
    this.indexing = indexing;
    this.smartJournal = smartJournal;
    this.settings = settings;
    this.jdbc = jdbc;
  }

  @Override
  public String sectionName() {
    return "ai";
  }

  @Override
  @Transactional(readOnly = true)
  public List<Map<String, Object>> export(UUID userId) {
    List<Map<String, Object>> rows = new ArrayList<>();
    for (var insight : insights.findByPatientIdOrderByCreatedAtDesc(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "journalInsight");
      row.put("entryId", insight.getEntryId());
      row.put("status", insight.getStatus());
      row.put("model", insight.getModel());
      row.put("promptVersion", insight.getPromptVersion());
      row.put(
          "emotions",
          insight.getEmotions().stream()
              .map(e -> Map.of("emotion", e.getEmotion(), "intensity", e.getIntensity()))
              .toList());
      row.put("themes", insight.getThemes());
      row.put("reflectionPrompts", insight.getReflectionPrompts());
      row.put("createdAt", insight.getCreatedAt());
      rows.add(row);
    }

    settings
        .findById(userId)
        .ifPresent(
            setting -> {
              Map<String, Object> row = new LinkedHashMap<>();
              row.put("type", "aiSettings");
              row.put("smartJournal", setting.isSmartJournal());
              row.put("personalRag", setting.isPersonalRag());
              rows.add(row);
            });
    return rows;
  }

  @Override
  @Transactional
  public Map<String, Integer> erase(UUID userId) {
    Map<String, Integer> done = new LinkedHashMap<>();
    done.put("indexedExcerpts", indexing.purge(userId));

    int insightCount = insights.findByPatientIdOrderByCreatedAtDesc(userId).size();
    smartJournal.purge(userId);
    done.put("journalInsights", insightCount);

    settings.findById(userId).ifPresent(settings::delete);
    done.put(
        "usageRecords",
        jdbc.sql("delete from ai_usage where patient_id = ?").param(userId).update());
    return done;
  }
}
