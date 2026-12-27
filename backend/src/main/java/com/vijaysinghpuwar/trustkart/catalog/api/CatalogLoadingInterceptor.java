package com.vijaysinghpuwar.trustkart.catalog.api;

import com.vijaysinghpuwar.trustkart.catalog.application.CatalogReadiness;
import com.vijaysinghpuwar.trustkart.common.error.ErrorCode;
import com.vijaysinghpuwar.trustkart.common.web.JsonErrorWriter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Answers catalog and search reads with 503 (never cached) until the first catalog load has finished. */
@Component
class CatalogLoadingInterceptor implements HandlerInterceptor, WebMvcConfigurer {

    private static final String RETRY_AFTER_SECONDS = "15";

    private final CatalogReadiness readiness;
    private final JsonErrorWriter errors;

    CatalogLoadingInterceptor(CatalogReadiness readiness, JsonErrorWriter errors) {
        this.readiness = readiness;
        this.errors = errors;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/v1/catalog/**", "/api/v1/search/**");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        if (readiness.isReady()) {
            return true;
        }
        response.setHeader(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS);
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        errors.write(response, ErrorCode.CATALOG_LOADING);
        return false;
    }
}
