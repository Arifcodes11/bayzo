# ---------- Build stage ----------
# Multi-module Maven build (build context = backend/):
#   bayzo-rules (Java 8) + bayzo-notify (Java 11) + bayzo-app (Java 17)
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app

# Cache dependencies first (parent + module POMs only)
COPY pom.xml .
COPY bayzo-rules/pom.xml bayzo-rules/pom.xml
COPY bayzo-notify/pom.xml bayzo-notify/pom.xml
COPY bayzo-app/pom.xml bayzo-app/pom.xml
RUN mvn -q -B dependency:go-offline || true

COPY bayzo-rules/src bayzo-rules/src
COPY bayzo-notify/src bayzo-notify/src
COPY bayzo-app/src bayzo-app/src
RUN mvn -q -B package -DskipTests

# ---------- Runtime stage ----------
FROM eclipse-temurin:17-jre-alpine
WORKDIR /app

RUN addgroup -S parkpulse && adduser -S parkpulse -G parkpulse
USER parkpulse

COPY --from=build /app/bayzo-app/target/bayzo-app.jar app.jar

# Tuned for Render's free 512 MB instance
ENV JAVA_OPTS="-Xmx320m -XX:+UseSerialGC -XX:MaxMetaspaceSize=128m"
ENV SPRING_PROFILES_ACTIVE=prod
ENV PORT=8080
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- "http://localhost:${PORT:-8080}/api/health" || exit 1

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar app.jar"]
