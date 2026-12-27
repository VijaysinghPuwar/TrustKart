package com.vijaysinghpuwar.trustkart.catalog.application;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Whether the catalog has been loaded completely at least once. The server accepts requests while a new database is
 * still being seeded (minutes on a small instance); without this check, visitors would see a half-empty store and the
 * CDN would keep that copy. Later catalog updates don't count: the previous products stay available throughout.
 */
@Component
public class CatalogReadiness {

    private final JdbcClient jdbc;
    private volatile boolean ready;

    public CatalogReadiness(JdbcClient jdbc, @Value("${trustkart.demo.seed-catalog:false}") boolean seeded) {
        this.jdbc = jdbc;
        this.ready = !seeded; // nothing to wait for when this instance doesn't load the catalog
    }

    /** One small query per call until the first seed has completed, then no work at all. */
    public boolean isReady() {
        if (!ready) {
            ready = jdbc.sql("SELECT EXISTS (SELECT 1 FROM catalog_seed_state)").query(Boolean.class).single();
        }
        return ready;
    }
}
