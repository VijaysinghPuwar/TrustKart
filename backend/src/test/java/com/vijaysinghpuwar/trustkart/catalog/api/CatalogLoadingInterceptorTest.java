package com.vijaysinghpuwar.trustkart.catalog.api;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.vijaysinghpuwar.trustkart.catalog.application.CatalogReadiness;
import com.vijaysinghpuwar.trustkart.common.error.ApiErrorFactory;
import com.vijaysinghpuwar.trustkart.common.web.JsonErrorWriter;
import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

class CatalogLoadingInterceptorTest {

    @RestController
    static class Catalog {
        @GetMapping("/api/v1/catalog/home")
        String home() {
            return "home";
        }
    }

    private final CatalogReadiness readiness = mock(CatalogReadiness.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new Catalog())
            .addInterceptors(new CatalogLoadingInterceptor(readiness,
                    new JsonErrorWriter(new ApiErrorFactory(Clock.systemUTC()), JsonMapper.builder().build())))
            .build();

    @Test
    void aCatalogThatIsStillLoadingIsAnUncacheable503() throws Exception {
        when(readiness.isReady()).thenReturn(false);
        mvc.perform(get("/api/v1/catalog/home"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().string("Retry-After", "15"))
                .andExpect(jsonPath("$.code").value("CATALOG_LOADING"));
    }

    @Test
    void aLoadedCatalogIsServedNormally() throws Exception {
        when(readiness.isReady()).thenReturn(true);
        mvc.perform(get("/api/v1/catalog/home")).andExpect(status().isOk()).andExpect(content().string("home"));
    }
}
