# syntax=docker/dockerfile:1.7
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /src
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q dependency:go-offline
COPY src src
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q package -DskipTests \
 && java -Djarmode=tools -jar target/trustkart-*.jar extract --layers --application-filename app.jar --destination /extracted

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S app && adduser -S -G app -H -s /sbin/nologin app && install -d -o app -g app /app
WORKDIR /app
COPY --from=build --chown=app:app /extracted/dependencies/ ./
COPY --from=build --chown=app:app /extracted/spring-boot-loader/ ./
COPY --from=build --chown=app:app /extracted/snapshot-dependencies/ ./
COPY --from=build --chown=app:app /extracted/application/ ./
USER app
# Class data sharing: start the context once at build time and save the parsed, verified classes, so a cold start on a
# fraction of a CPU doesn't redo that work. The run stops as soon as the context is ready and never opens a
# connection: migrations and schema validation are off and Hibernate is told its dialect instead of asking a database.
# It must use this image's own JRE and the same classpath as the entrypoint, or the JVM ignores the archive.
RUN TRUSTKART_DB_PASSWORD=unused TRUSTKART_JWT_SECRET=build-time-only-build-time-only-build-time-only \
    java -XX:ArchiveClassesAtExit=app.jsa -XX:+UseSerialGC -Dspring.context.exit=onRefresh -Dspring.profiles.active=prod \
      -Dspring.flyway.enabled=false -Dspring.jpa.hibernate.ddl-auto=none \
      -Dspring.jpa.properties.hibernate.boot.allow_jdbc_metadata_access=false \
      -Dspring.jpa.database-platform=org.hibernate.dialect.PostgreSQLDialect \
      -jar app.jar > /tmp/cds.log 2>&1 || { cat /tmp/cds.log; exit 1; }; rm -f /tmp/cds.log; test -s app.jsa
EXPOSE 8080
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "-XX:SharedArchiveFile=app.jsa", "-jar", "app.jar"]
