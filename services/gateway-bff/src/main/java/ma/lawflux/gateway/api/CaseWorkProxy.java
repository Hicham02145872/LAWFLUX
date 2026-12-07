package ma.lawflux.gateway.api;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import jakarta.servlet.http.HttpServletRequest;

@RestController
class CaseWorkProxy {
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    private final String caseServiceUrl;

    CaseWorkProxy(@Value("${lawflux.case-work-url:http://localhost:8082}") String caseServiceUrl) {
        this.caseServiceUrl = caseServiceUrl;
    }

    @RequestMapping({"/api/clients", "/api/clients/{id}", "/api/clients/{id}/archiver",
            "/api/dossiers", "/api/dossiers/page", "/api/dossiers/{id}", "/api/dossiers/{id}/archiver",
            "/api/dossiers/{id}/historique", "/api/dossiers/{id}/commentaires", "/api/dossiers/{id}/candidats",
            "/api/dossiers/{id}/responsables",
            "/api/membres/moi",
            "/api/taches", "/api/taches/{id}", "/api/taches/{id}/terminer", "/api/taches/{id}/rouvrir",
            "/api/portail/dossiers", "/api/portail/dossiers/page", "/api/portail/dossiers/{id}"})
    ResponseEntity<String> forward(HttpServletRequest request, @AuthenticationPrincipal Jwt jwt) throws Exception {
        String path = request.getRequestURI().substring("/api".length());
        String query = request.getQueryString();
        URI uri = URI.create(caseServiceUrl + "/internal/work" + path + (query == null ? "" : "?" + query));
        byte[] body = request.getInputStream().readAllBytes();
        HttpRequest upstream = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(8))
                .header("Authorization", "Bearer " + jwt.getTokenValue())
                .header("Content-Type", "application/json")
                .method(request.getMethod(), body.length == 0 ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofByteArray(body)).build();
        HttpResponse<String> response = client.send(upstream, HttpResponse.BodyHandlers.ofString());
        return ResponseEntity.status(HttpStatus.valueOf(response.statusCode()))
                .header(HttpHeaders.CONTENT_TYPE, "application/json").body(response.body());
    }

    HttpResponse<String> portalCase(UUID caseId, Jwt jwt) throws IOException, InterruptedException {
        URI uri = URI.create(caseServiceUrl + "/internal/work/portail/dossiers/" + caseId);
        HttpRequest upstream = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(8))
                .header("Authorization", "Bearer " + jwt.getTokenValue()).GET().build();
        return client.send(upstream, HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> dashboard(Jwt jwt) throws IOException, InterruptedException {
        URI uri = URI.create(caseServiceUrl + "/internal/work/tableau-de-bord");
        HttpRequest upstream = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(5))
                .header("Authorization", "Bearer " + jwt.getTokenValue()).GET().build();
        return client.send(upstream, HttpResponse.BodyHandlers.ofString());
    }
}
