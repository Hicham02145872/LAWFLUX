package ma.lawflux.gateway.api;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class DashboardController {
    private final CaseWorkProxy cases;
    private final ObjectMapper mapper;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(1)).build();
    private final URI billingUri;

    DashboardController(CaseWorkProxy cases, ObjectMapper mapper,
            @Value("${lawflux.billing-work-url:http://localhost:8084}") String billingUrl) {
        this.cases = cases;
        this.mapper = mapper;
        this.billingUri = URI.create(billingUrl + "/internal/billing/tableau-de-bord");
    }

    @GetMapping("/api/tableau-de-bord")
    ResponseEntity<?> summary(@AuthenticationPrincipal Jwt jwt) {
        HttpResponse<String> caseResponse;
        try { caseResponse = cases.dashboard(jwt); }
        catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Service des dossiers indisponible", e);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Service des dossiers indisponible", e);
        }
        if (caseResponse.statusCode() != 200) {
            return ResponseEntity.status(caseResponse.statusCode()).contentType(MediaType.APPLICATION_JSON)
                    .body(caseResponse.body());
        }

        JsonNode caseData;
        try { caseData = mapper.readTree(caseResponse.body()); }
        catch (JsonProcessingException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Statistiques de dossiers invalides", e);
        }
        if (caseData == null || !caseData.path("casesByStatus").isArray()
                || !caseData.path("overdueTasks").canConvertToInt())
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Statistiques de dossiers invalides");

        Metric hours = Metric.unavailable("h");
        Metric unpaid = Metric.unavailable("MAD");
        // Chef de projet (US-28) : seules les valeurs autorisées par billing-service sont reprises.
        // Son absence ou son délai dépassé ne doit pas masquer les statistiques de dossiers.
        try {
            HttpRequest request = HttpRequest.newBuilder(billingUri).timeout(Duration.ofSeconds(2))
                    .header("Authorization", "Bearer " + jwt.getTokenValue()).GET().build();
            HttpResponse<String> billingResponse = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (billingResponse.statusCode() == 200) {
                JsonNode billingData = mapper.readTree(billingResponse.body());
                if (billingData != null && billingData.isObject()) {
                    hours = metric(billingData.path("hours"), "h");
                    unpaid = metric(billingData.path("unpaid"), "MAD");
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (IOException e) {
            // Le tableau de bord reste utilisable pendant une panne du module de facturation.
        }
        return ResponseEntity.ok(new Summary(caseData.get("casesByStatus"),
                caseData.get("overdueTasks").intValue(), hours, unpaid));
    }

    private static Metric metric(JsonNode raw, String unit) {
        if (!raw.isObject() || !raw.path("available").asBoolean(false)
                || !raw.path("value").isNumber() || !unit.equals(raw.path("unit").asText()))
            return Metric.unavailable(unit);
        BigDecimal value = raw.path("value").decimalValue();
        return value.signum() < 0 ? Metric.unavailable(unit) : new Metric(true, value, unit);
    }

    record Metric(boolean available, BigDecimal value, String unit) {
        static Metric unavailable(String unit) { return new Metric(false, null, unit); }
    }
    record Summary(JsonNode casesByStatus, int overdueTasks, Metric hours, Metric unpaid) {}
}
