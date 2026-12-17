package com.parkpulse.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.util.List;
import java.util.Map;

/**
 * Startup schema migration for databases created by older Bayzo/ParkPulse
 * versions. Hibernate {@code ddl-auto=update} adds tables/columns but never
 * alters existing CHECK constraints, so when enum values grow (Role gained
 * DRIVER/OWNER, BookingStatus gained PENDING_PAYMENT/EXPIRED/CHECKED_IN, ...)
 * the old constraint rejects new rows and seeding crash-loops the deploy.
 *
 * <p>This runner executes before {@link DataSeeder} (highest precedence) and,
 * on PostgreSQL only:
 * <ul>
 *   <li>drops every CHECK constraint referencing an enum column below and
 *       recreates it with the full current value set (idempotent);</li>
 *   <li>adds {@code bookings.reminder_sent} with a default and backfills
 *       nulls before enforcing NOT NULL (same for notifications.is_read).</li>
 * </ul>
 * On H2 (local/tests) the schema is created fresh from the entities, so the
 * migration is skipped. Every statement is individually guarded: a failure
 * is logged, never fatal by itself.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class SchemaMigration implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(SchemaMigration.class);

    /** table -> column -> allowed enum values (must mirror the JPA enums). */
    private static final Map<String, Map<String, List<String>>> ENUM_COLUMNS = Map.of(
            "users", Map.of("role", List.of("USER", "DRIVER", "OWNER", "ADMIN")),
            "bookings", Map.of("status", List.of(
                    "PENDING_PAYMENT", "CONFIRMED", "ACTIVE", "CHECKED_IN",
                    "COMPLETED", "CANCELLED", "EXPIRED")),
            "payments", Map.of(
                    "method", List.of("UPI_QR"),
                    "status", List.of("PENDING", "PAID", "FAILED", "REFUNDED", "REFUND_PENDING")),
            "deck_applications", Map.of("status", List.of("PENDING", "APPROVED", "REJECTED")),
            "parking_slots", Map.of(
                    "type", List.of("CAR", "BIKE", "EV"),
                    "status", List.of("AVAILABLE", "HELD", "BOOKED", "OCCUPIED", "MAINTENANCE")));

    private final JdbcTemplate jdbc;
    private final DataSource dataSource;

    public SchemaMigration(JdbcTemplate jdbc, DataSource dataSource) {
        this.jdbc = jdbc;
        this.dataSource = dataSource;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!isPostgres()) {
            log.info("Schema migration skipped (non-PostgreSQL datasource)");
            return;
        }
        ENUM_COLUMNS.forEach((table, columns) ->
                columns.forEach((column, values) -> refreshCheckConstraint(table, column, values)));
        ensureBooleanColumn("bookings", "reminder_sent");
        ensureBooleanColumn("notifications", "is_read");
        log.info("Schema migration complete");
    }

    private boolean isPostgres() {
        try (Connection connection = dataSource.getConnection()) {
            String product = connection.getMetaData().getDatabaseProductName();
            return product != null && product.toLowerCase().contains("postgres");
        } catch (Exception e) {
            log.warn("Could not detect database product: {}", e.getMessage());
            return false;
        }
    }

    private boolean tableExists(String table) {
        try {
            Boolean exists = jdbc.queryForObject(
                    "SELECT to_regclass(?) IS NOT NULL", Boolean.class, "public." + table);
            return Boolean.TRUE.equals(exists);
        } catch (Exception e) {
            log.warn("Table existence check failed for {}: {}", table, e.getMessage());
            return false;
        }
    }

    /** Drop CHECK constraints referencing the column, recreate with full values. */
    private void refreshCheckConstraint(String table, String column, List<String> values) {
        if (!tableExists(table)) {
            return;
        }
        try {
            List<String> constraints = jdbc.queryForList(
                    "SELECT conname FROM pg_constraint "
                            + "WHERE conrelid = ?::regclass AND contype = 'c' "
                            + "AND pg_get_constraintdef(oid) ILIKE ?",
                    String.class, "public." + table, "%" + column + "%");
            for (String constraint : constraints) {
                exec("ALTER TABLE " + table + " DROP CONSTRAINT IF EXISTS \"" + constraint + "\"");
            }
            String allowed = String.join(", ",
                    values.stream().map(v -> "'" + v + "'").toList());
            exec("ALTER TABLE " + table + " ADD CONSTRAINT " + table + "_" + column + "_check "
                    + "CHECK (" + column + " IN (" + allowed + "))");
        } catch (Exception e) {
            log.warn("Check-constraint refresh failed for {}.{}: {}", table, column, e.getMessage());
        }
    }

    /** Add a NOT NULL boolean column safely to a table that may hold rows. */
    private void ensureBooleanColumn(String table, String column) {
        if (!tableExists(table)) {
            return;
        }
        exec("ALTER TABLE " + table + " ADD COLUMN IF NOT EXISTS " + column
                + " boolean NOT NULL DEFAULT false");
        exec("UPDATE " + table + " SET " + column + " = false WHERE " + column + " IS NULL");
        exec("ALTER TABLE " + table + " ALTER COLUMN " + column + " SET DEFAULT false");
        exec("ALTER TABLE " + table + " ALTER COLUMN " + column + " SET NOT NULL");
    }

    private void exec(String sql) {
        try {
            jdbc.execute(sql);
        } catch (Exception e) {
            log.warn("Migration statement failed [{}]: {}", sql, e.getMessage());
        }
    }
}
