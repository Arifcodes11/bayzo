package com.parkpulse.config;

import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.annotation.EnableKafka;
import org.springframework.kafka.config.ConcurrentKafkaListenerContainerFactory;
import org.springframework.kafka.core.ConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.core.ProducerFactory;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.HashMap;
import java.util.Map;

/**
 * Kafka is optional: only created when KAFKA_BOOTSTRAP_SERVERS is set.
 * When KAFKA_USERNAME/KAFKA_PASSWORD are present we use SASL_SSL with
 * SCRAM-SHA-256, which is what Aiven for Apache Kafka expects.
 * Bookings never fail because Kafka is unavailable (see BookingEventPublisher).
 */
@Configuration
@EnableKafka
@ConditionalOnExpression("'${parkpulse.kafka-bootstrap-servers:}' != ''")
public class KafkaConfig {

    private static final Logger log = LoggerFactory.getLogger(KafkaConfig.class);

    private final String bootstrapServers;
    private final String username;
    private final String password;
    private final String caCertPem;

    public KafkaConfig(@Value("${parkpulse.kafka-bootstrap-servers}") String bootstrapServers,
                       @Value("${parkpulse.kafka-username:}") String username,
                       @Value("${parkpulse.kafka-password:}") String password,
                       @Value("${parkpulse.kafka-ca-cert:}") String caCertPem) {
        this.bootstrapServers = bootstrapServers;
        this.username = username;
        this.password = password;
        this.caCertPem = caCertPem;
        log.info("Kafka configured with bootstrap servers {}", bootstrapServers);
    }

    /**
     * Aiven signs broker certificates with a project CA that the JVM does not
     * trust by default (PKIX path building failed). When KAFKA_CA_CERT holds
     * that CA's PEM, build a PKCS12 truststore from it at startup.
     */
    private void applyTruststore(Map<String, Object> props) {
        if (caCertPem == null || caCertPem.isBlank()) {
            return;
        }
        try {
            String pem = caCertPem.replace("\\n", "\n");
            CertificateFactory cf = CertificateFactory.getInstance("X.509");
            X509Certificate cert = (X509Certificate) cf.generateCertificate(
                    new ByteArrayInputStream(pem.getBytes(StandardCharsets.UTF_8)));
            KeyStore truststore = KeyStore.getInstance("PKCS12");
            truststore.load(null, null);
            truststore.setCertificateEntry("aiven-ca", cert);
            File file = File.createTempFile("parkpulse-kafka-truststore", ".p12");
            file.deleteOnExit();
            // Not a secret: password for the throwaway truststore file built
            // above from the public CA cert; it never leaves this process.
            char[] storePassword = "bayzo-truststore".toCharArray();
            try (FileOutputStream out = new FileOutputStream(file)) {
                truststore.store(out, storePassword);
            }
            props.put("ssl.truststore.location", file.getAbsolutePath());
            props.put("ssl.truststore.password", new String(storePassword));
            props.put("ssl.truststore.type", "PKCS12");
            log.info("Kafka TLS truststore built from KAFKA_CA_CERT");
        } catch (Exception e) {
            log.warn("Could not build Kafka truststore from KAFKA_CA_CERT: {}", e.getMessage());
        }
    }

    private void applySasl(Map<String, Object> props) {
        if (username != null && !username.isBlank()) {
            props.put("security.protocol", "SASL_SSL");
            props.put("sasl.mechanism", "SCRAM-SHA-256");
            props.put("sasl.jaas.config",
                    "org.apache.kafka.common.security.scram.ScramLoginModule required "
                            + "username=\"" + username + "\" password=\"" + password + "\";");
        }
    }

    @Bean
    public ProducerFactory<String, String> producerFactory() {
        Map<String, Object> props = new HashMap<>();
        props.put(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
        props.put(ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        props.put(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        props.put(ProducerConfig.ACKS_CONFIG, "all");
        props.put(ProducerConfig.RETRIES_CONFIG, 3);
        // Fail fast instead of blocking a booking request when the broker is down.
        props.put(ProducerConfig.MAX_BLOCK_MS_CONFIG, 3000);
        props.put(ProducerConfig.REQUEST_TIMEOUT_MS_CONFIG, 5000);
        props.put(ProducerConfig.DELIVERY_TIMEOUT_MS_CONFIG, 10000);
        applySasl(props);
        applyTruststore(props);
        return new DefaultKafkaProducerFactory<>(props);
    }

    @Bean
    public KafkaTemplate<String, String> kafkaTemplate(ProducerFactory<String, String> producerFactory) {
        return new KafkaTemplate<>(producerFactory);
    }

    @Bean
    public ConsumerFactory<String, String> consumerFactory() {
        Map<String, Object> props = new HashMap<>();
        props.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
        props.put(ConsumerConfig.GROUP_ID_CONFIG, "parkpulse-backend");
        props.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "latest");
        props.put(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, true);
        applySasl(props);
        applyTruststore(props);
        return new DefaultKafkaConsumerFactory<>(props);
    }

    @Bean
    public ConcurrentKafkaListenerContainerFactory<String, String> kafkaListenerContainerFactory(
            ConsumerFactory<String, String> consumerFactory) {
        ConcurrentKafkaListenerContainerFactory<String, String> factory =
                new ConcurrentKafkaListenerContainerFactory<>();
        factory.setConsumerFactory(consumerFactory);
        return factory;
    }
}
