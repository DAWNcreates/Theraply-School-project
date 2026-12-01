package com.theraply.shared.outbox;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Where fake senders (SMS, email, push) write instead of contacting a provider. A demo-only
 * endpoint exposes it so flows such as phone verification can be demonstrated without a real
 * gateway.
 *
 * <p>Rows may contain message bodies, so the outbox exists only in non-production profiles and its
 * table is dropped from any production deployment by configuration, never served to patients.
 */
@Component
public class DevOutbox {

  public record Entry(
      UUID id, Instant sentAt, String channel, String destination, String subject, String body) {}

  private final JdbcClient jdbc;
  private final Clock clock;

  public DevOutbox(JdbcClient jdbc, Clock clock) {
    this.jdbc = jdbc;
    this.clock = clock;
  }

  public void record(String channel, String destination, String subject, String body) {
    jdbc.sql(
            """
            insert into dev_outbox (id, sent_at, channel, destination, subject, body)
            values (:id, :sentAt, :channel, :destination, :subject, :body)
            """)
        .param("id", UUID.randomUUID())
        .param("sentAt", java.sql.Timestamp.from(clock.instant()))
        .param("channel", channel)
        .param("destination", destination)
        .param("subject", subject)
        .param("body", body)
        .update();
  }

  /** Most recent entries first, optionally filtered by destination. */
  public List<Entry> recent(String destination, int limit) {
    return jdbc.sql(
            """
            select id, sent_at, channel, destination, subject, body
              from dev_outbox
             where (:destination is null or destination = :destination)
             order by sent_at desc
             limit :limit
            """)
        .param("destination", destination)
        .param("limit", limit)
        .query(
            (rs, rowNum) ->
                new Entry(
                    rs.getObject("id", UUID.class),
                    rs.getTimestamp("sent_at").toInstant(),
                    rs.getString("channel"),
                    rs.getString("destination"),
                    rs.getString("subject"),
                    rs.getString("body")))
        .list();
  }

  public void clear() {
    jdbc.sql("delete from dev_outbox").update();
  }
}
