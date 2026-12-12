FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /workspace
COPY backend-java/pom.xml ./pom.xml
COPY backend-java/src ./src
RUN mvn -B -DskipTests clean package

FROM eclipse-temurin:21-jre
WORKDIR /opt/daimi
RUN useradd --system --create-home --home-dir /home/daimi daimi
COPY --from=build /workspace/target/daimi-api.jar /opt/daimi/daimi-api.jar
USER daimi
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "exec java -XX:+UseG1GC -XX:MaxRAMPercentage=75 -Dserver.port=${PORT:-8080} -jar /opt/daimi/daimi-api.jar"]
