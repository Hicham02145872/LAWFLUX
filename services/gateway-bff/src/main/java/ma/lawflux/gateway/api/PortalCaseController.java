package ma.lawflux.gateway.api;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class PortalCaseController {
    private final CaseWorkProxy cases;
    private final DocumentController documents;
    private final ObjectMapper mapper;

    PortalCaseController(CaseWorkProxy cases, DocumentController documents, ObjectMapper mapper) {
        this.cases = cases;
        this.documents = documents;
        this.mapper = mapper;
    }

    @GetMapping("/api/portail/dossiers/{rawId}/synthese")
    ResponseEntity<?> summary(@PathVariable("rawId") String rawId, @AuthenticationPrincipal Jwt jwt) {
        UUID caseId;
        try { caseId = UUID.fromString(rawId); }
        catch (IllegalArgumentException e) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Identifiant invalide"); }

        // Le dossier doit être lisible avant toute consultation de ses pièces.
        HttpResponse<String> response;
        try { response = cases.portalCase(caseId, jwt); }
        catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Service des dossiers indisponible", e);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Service des dossiers indisponible", e);
        }
        if (response.statusCode() != 200) {
            return ResponseEntity.status(response.statusCode()).contentType(MediaType.APPLICATION_JSON).body(response.body());
        }
        JsonNode raw;
        try { raw = mapper.readTree(response.body()); }
        catch (JsonProcessingException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Réponse de dossier invalide", e);
        }
        if (!raw.isObject() || !caseId.toString().equals(raw.path("id").asText()))
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Réponse de dossier invalide");
        PortalDossier dossier = new PortalDossier(raw.path("id").asText(), raw.path("title").asText(),
                raw.path("description").asText(), raw.path("status").asText(), raw.path("clientId").asText(),
                raw.path("clientName").isTextual() ? raw.path("clientName").asText() : null,
                raw.path("createdAt").asText());
        List<DocumentController.DocumentItem> shared;
        boolean documentsAvailable = true;
        try { shared = documents.list(caseId.toString(), jwt); }
        catch (ResponseStatusException e) {
            if (!e.getStatusCode().is5xxServerError()) throw e;
            // Chef de projet (US-13) : conserver la fiche autorisée si le service documentaire est en panne.
            shared = List.of();
            documentsAvailable = false;
        }
        return ResponseEntity.ok(new PortalSummary(dossier, shared, documentsAvailable));
    }

    record PortalDossier(String id, String title, String description, String status, String clientId,
                         String clientName, String createdAt) {}
    record PortalSummary(PortalDossier dossier, List<DocumentController.DocumentItem> documents,
                         boolean documentsAvailable) {}
}
