package com.vijaysinghpuwar.trustkart.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import com.vijaysinghpuwar.trustkart.catalog.application.CatalogReadiness;
import com.vijaysinghpuwar.trustkart.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/** A database that is still being seeded for the first time must not be served as if it were the whole store. */
@IntegrationTest
@Transactional // rolls the seed state back, so other tests keep their seeded catalog
class CatalogReadinessIT {

    @Autowired
    JdbcClient jdbc;

    @Test
    void notReadyUntilTheFirstSeedHasCompleted() {
        jdbc.sql("DELETE FROM catalog_seed_state").update();
        CatalogReadiness readiness = new CatalogReadiness(jdbc, true);
        assertThat(readiness.isReady()).isFalse();

        jdbc.sql("INSERT INTO catalog_seed_state (id, fingerprint, products) VALUES (1, 'test', 1)").update();
        assertThat(readiness.isReady()).isTrue();
    }

    @Test
    void anInstanceThatDoesNotSeedServesWhateverTheDatabaseHolds() {
        jdbc.sql("DELETE FROM catalog_seed_state").update();
        assertThat(new CatalogReadiness(jdbc, false).isReady()).isTrue();
    }
}
