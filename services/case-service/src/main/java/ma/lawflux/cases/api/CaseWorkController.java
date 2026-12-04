package ma.lawflux.cases.api;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import ma.lawflux.cases.application.CaseAccessService;
import ma.lawflux.cases.application.CaseCaller;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/internal/work")
public class CaseWorkController {
    private static final String TASK_SELECT = "SELECT t.id,t.case_id AS \"caseId\",t.title,t.description,t.due_at AS \"dueAt\","
            + "t.completed_at AS \"completedAt\",t.assignee_id AS \"assigneeId\","
            + "COALESCE(d.display_name,t.assignee_id::text) AS \"assigneeName\","
            + "t.priority,(t.completed_at IS NULL AND t.due_at<now()) AS overdue "
            + "FROM case_tasks t JOIN case_records c ON c.id=t.case_id AND c.cabinet_id=t.cabinet_id "
            + "LEFT JOIN cabinet_directory d ON d.cabinet_id=t.cabinet_id AND d.user_id=t.assignee_id ";
    private final JdbcTemplate db;
    private final CaseAccessService access;

    public CaseWorkController(JdbcTemplate db, CaseAccessService access) {
        this.db = db;
        this.access = access;
    }

    private CaseCaller caller(Jwt jwt) {
        try {
            UUID user = UUID.fromString(jwt.getSubject());
            UUID cabinet = UUID.fromString(jwt.getClaimAsString("cabinet_id"));
            Object realm = jwt.getClaim("realm_access");
            Object raw = realm instanceof Map<?, ?> map ? map.get("roles") : null;
            var roles = raw instanceof List<?> list ? list.stream().filter(String.class::isInstance)
                    .map(String.class::cast).collect(java.util.stream.Collectors.toSet()) : java.util.Set.<String>of();
            String role = roles.contains("cabinet_manager") ? "cabinet_manager"
                    : roles.contains("lawyer") ? "lawyer" : roles.contains("assistant") ? "assistant"
                    : roles.contains("client") ? "client" : null;
            return new CaseCaller(user, cabinet, roles);
        } catch (RuntimeException e) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cabinet absent du jeton");
        }
    }

    private void manager(CaseCaller caller) {
        if (!caller.hasRole("cabinet_manager")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private void staff(CaseCaller caller, UUID caseId) {
        if (!access.allowed(caller, caseId, "DOCUMENT_WRITE")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private void readable(CaseCaller caller, UUID caseId) {
        if (!access.allowed(caller, caseId, "CASE_READ")) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    private UUID id(String raw) {
        try { return UUID.fromString(raw); }
        catch (RuntimeException e) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Identifiant invalide"); }
    }

    private String required(String value, int max) {
        if (value == null || value.isBlank() || value.length() > max)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Champ obligatoire ou trop long");
        return value.trim();
    }

    private String optional(String value, int max) {
        if (value == null || value.isBlank()) return null;
        if (value.length() > max) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Champ trop long");
        return value.trim();
    }

    @GetMapping("/membres/moi")
    public Map<String, Object> register(@AuthenticationPrincipal Jwt jwt) {
        CaseCaller caller = caller(jwt);
        String role = caller.hasRole("cabinet_manager") ? "cabinet_manager"
                : caller.hasRole("lawyer") ? "lawyer" : caller.hasRole("assistant") ? "assistant"
                : caller.hasRole("client") ? "client" : null;
        if (role == null) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        String name = jwt.getClaimAsString("preferred_username");
        db.update("INSERT INTO cabinet_directory (cabinet_id,user_id,display_name,member_role) "
                + "VALUES (?,?,?,?) ON CONFLICT (cabinet_id,user_id) DO UPDATE SET "
                + "display_name=excluded.display_name,member_role=excluded.member_role,last_seen_at=now()",
                caller.cabinetId(), caller.userId(), name == null ? caller.userId().toString() : name, role);
        return Map.of("userId", caller.userId());
    }

    @GetMapping("/dossiers/{rawId}/candidats")
    public List<Map<String, Object>> candidates(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId) {
        CaseCaller caller = caller(jwt);
        UUID caseId = id(rawId);
        readable(caller, caseId);
        if (caller.hasRole("client")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        // Chef de projet : les membres apparaissent après leur première connexion au cabinet.
        // L'identité et le rôle viennent du jeton signé ; l'API US-04 pourra remplacer ce répertoire.
        return db.queryForList("SELECT user_id AS \"userId\",display_name AS \"displayName\",member_role AS role "
                + "FROM cabinet_directory WHERE cabinet_id=? AND (member_role IN ('lawyer','assistant') "
                + "OR (? AND member_role='client')) ORDER BY member_role,display_name",
                caller.cabinetId(), caller.hasRole("cabinet_manager"));
    }

    @GetMapping("/clients")
    public List<Map<String, Object>> clients(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String search, @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page) {
        CaseCaller caller = caller(jwt);
        manager(caller);
        String state = status == null ? "" : status;
        if (!List.of("", "ACTIVE", "ARCHIVED").contains(state))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Statut client invalide");
        String term = "%" + (search == null ? "" : search.trim()) + "%";
        return db.queryForList("SELECT id, name, email, phone, client_type AS \"clientType\", "
                + "ice, registration_number AS \"registrationNumber\", tax_number AS \"taxNumber\", "
                + "address, city, representative_name AS \"representativeName\", archived_at AS \"archivedAt\" FROM clients "
                + "WHERE cabinet_id = ? AND (name ILIKE ? OR email ILIKE ?) "
                + "AND (?='' OR (?='ACTIVE' AND archived_at IS NULL) OR (?='ARCHIVED' AND archived_at IS NOT NULL)) "
                + "ORDER BY name, id LIMIT 50 OFFSET ?", caller.cabinetId(), term, term,
                state, state, state, Math.max(0, page) * 50);
    }

    @PostMapping("/clients")
    public Map<String, UUID> createClient(@AuthenticationPrincipal Jwt jwt, @RequestBody ClientInput input) {
        CaseCaller caller = caller(jwt);
        manager(caller);
        UUID id = UUID.randomUUID();
        String type = clientType(input.clientType());
        db.update("INSERT INTO clients (id,cabinet_id,name,email,phone,client_type,ice,registration_number,tax_number,address,city,representative_name) "
                + "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                id, caller.cabinetId(), required(input.name(), 255), optional(input.email(), 255), optional(input.phone(), 80),
                type, optional(input.ice(), 32), optional(input.registrationNumber(), 80), optional(input.taxNumber(), 80),
                optional(input.address(), 500), optional(input.city(), 120), optional(input.representativeName(), 255));
        return Map.of("id", id);
    }

    @GetMapping("/clients/{rawId}")
    public Map<String, Object> client(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId) {
        CaseCaller caller = caller(jwt);
        manager(caller);
        return db.queryForList("SELECT id,name,email,phone,client_type AS \"clientType\",ice, "
                + "registration_number AS \"registrationNumber\",tax_number AS \"taxNumber\",address,city, "
                + "representative_name AS \"representativeName\",archived_at AS \"archivedAt\" FROM clients WHERE cabinet_id=? AND id=?",
                caller.cabinetId(), id(rawId)).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @PutMapping("/clients/{rawId}")
    public void updateClient(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId, @RequestBody ClientInput input) {
        CaseCaller caller = caller(jwt);
        manager(caller);
        int count = db.update("UPDATE clients SET name=?,email=?,phone=?,client_type=?,ice=?,registration_number=?,tax_number=?, "
                + "address=?,city=?,representative_name=? WHERE id=? AND cabinet_id=? AND archived_at IS NULL",
                required(input.name(), 255), optional(input.email(), 255), optional(input.phone(), 80), clientType(input.clientType()),
                optional(input.ice(), 32), optional(input.registrationNumber(), 80), optional(input.taxNumber(), 80),
                optional(input.address(), 500), optional(input.city(), 120), optional(input.representativeName(), 255),
                id(rawId), caller.cabinetId());
        if (count == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    @PostMapping("/clients/{rawId}/archiver")
    public void archiveClient(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId) {
        CaseCaller caller = caller(jwt);
        manager(caller);
        int count = db.update("UPDATE clients SET archived_at=now() WHERE id=? AND cabinet_id=? AND archived_at IS NULL",
                id(rawId), caller.cabinetId());
        if (count == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    @GetMapping({"/dossiers", "/portail/dossiers"})
    public List<Map<String, Object>> cases(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String search, @RequestParam(required = false) String status,
            @RequestParam(required = false) String clientId,
            @RequestParam(defaultValue = "0") int page) {
        CaseCaller caller = caller(jwt);
        String term = "%" + (search == null ? "" : search.trim()) + "%";
        String state = status == null ? "" : status;
        String scopedClient = clientId == null || clientId.isBlank() ? "" : id(clientId).toString();
        return db.queryForList("SELECT c.id,c.title,c.description,c.status,c.client_id AS \"clientId\", "
                + "CASE WHEN ? THEN NULL ELSE cl.name END AS \"clientName\",c.created_at AS \"createdAt\" "
                + "FROM case_records c LEFT JOIN clients cl ON cl.id=c.client_id AND cl.cabinet_id=c.cabinet_id "
                + "WHERE c.cabinet_id=? AND c.title ILIKE ? AND (?='' OR c.status=?) "
                + "AND (?='' OR c.client_id::text=?) AND "
                + "( ? OR EXISTS (SELECT 1 FROM case_access_grants g WHERE g.case_id=c.id AND g.cabinet_id=c.cabinet_id "
                + "AND g.user_id=? AND g.revoked_at IS NULL AND g.kind=?)) ORDER BY c.created_at DESC LIMIT 50 OFFSET ?",
                caller.hasRole("client"), caller.cabinetId(), term, state, state, scopedClient, scopedClient,
                caller.hasRole("cabinet_manager"), caller.userId(),
                caller.hasRole("client") ? "CLIENT" : "STAFF", Math.max(0, page) * 50);
    }

    @PostMapping("/dossiers")
    @Transactional
    public Map<String, UUID> createCase(@AuthenticationPrincipal Jwt jwt, @RequestBody CaseInput input) {
        CaseCaller caller = caller(jwt);
        manager(caller);
        UUID caseId = UUID.randomUUID();
        UUID clientId = id(input.clientId());
        if (db.queryForObject("SELECT count(*) FROM clients WHERE id=? AND cabinet_id=? AND archived_at IS NULL",
                Integer.class, clientId, caller.cabinetId()) == 0)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Client introuvable");
        db.update("INSERT INTO case_records (id,cabinet_id,client_id,title,status,description) VALUES (?,?,?,?,?,?)",
                caseId, caller.cabinetId(), clientId, required(input.title(), 255), "OPEN", input.description() == null ? "" : input.description());
        history(caller, caseId, "CREATED");
        return Map.of("id", caseId);
    }

    @GetMapping({"/dossiers/{rawId}", "/portail/dossiers/{rawId}"})
    public Map<String, Object> getCase(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId) {
        CaseCaller caller = caller(jwt);
        UUID caseId = id(rawId);
        readable(caller, caseId);
        return db.queryForMap("SELECT c.id,c.title,c.description,c.status,c.client_id AS \"clientId\", "
                + "CASE WHEN ? THEN NULL ELSE cl.name END AS \"clientName\",c.created_at AS \"createdAt\" "
                + "FROM case_records c LEFT JOIN clients cl ON cl.id=c.client_id AND cl.cabinet_id=c.cabinet_id "
                + "WHERE c.id=? AND c.cabinet_id=?", caller.hasRole("client"), caseId, caller.cabinetId());
    }

    @PutMapping("/dossiers/{rawId}")
    @Transactional
    public void updateCase(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId, @RequestBody CaseInput input) {
        CaseCaller caller = caller(jwt);
        manager(caller);
        UUID caseId = id(rawId);
        String status = required(input.status(), 32);
        if (!List.of("OPEN", "IN_PROGRESS", "CLOSED").contains(status))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Statut invalide");
        UUID clientId = id(input.clientId());
        if (db.queryForObject("SELECT count(*) FROM clients WHERE id=? AND cabinet_id=? AND archived_at IS NULL",
                Integer.class, clientId, caller.cabinetId()) == 0)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Client introuvable");
        int count = db.update("UPDATE case_records SET title=?,description=?,status=?,client_id=? WHERE id=? AND cabinet_id=? AND archived_at IS NULL",
                required(input.title(), 255), input.description() == null ? "" : input.description(), status,
                clientId, caseId, caller.cabinetId());
        if (count == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        history(caller, caseId, "UPDATED");
    }

    @PostMapping("/dossiers/{rawId}/archiver")
    @Transactional
    public void archiveCase(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId) {
        CaseCaller caller = caller(jwt);
        manager(caller);
        UUID caseId = id(rawId);
        int count = db.update("UPDATE case_records SET status='ARCHIVED',archived_at=now() WHERE id=? AND cabinet_id=? AND archived_at IS NULL",
                caseId, caller.cabinetId());
        if (count == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        history(caller, caseId, "ARCHIVED");
    }

    @GetMapping("/dossiers/{rawId}/historique")
    public List<Map<String, Object>> history(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId,
            @RequestParam(defaultValue = "0") int page) {
        CaseCaller caller = caller(jwt);
        if (caller.hasRole("client")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        UUID caseId = id(rawId);
        readable(caller, caseId);
        return db.queryForList("SELECT h.actor_id AS \"actorId\",COALESCE(d.display_name,h.actor_id::text) AS \"actorName\", "
                + "h.event_type AS \"eventType\",h.created_at AS \"createdAt\" "
                + "FROM case_history h LEFT JOIN cabinet_directory d ON d.cabinet_id=h.cabinet_id AND d.user_id=h.actor_id "
                + "WHERE h.cabinet_id=? AND h.case_id=? ORDER BY h.created_at DESC LIMIT 50 OFFSET ?",
                caller.cabinetId(), caseId, Math.max(0, page) * 50);
    }

    @GetMapping("/dossiers/{rawId}/commentaires")
    public List<Map<String, Object>> comments(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId) {
        CaseCaller caller = caller(jwt);
        UUID caseId = id(rawId);
        readable(caller, caseId);
        return db.queryForList("SELECT c.id,c.author_id AS \"authorId\",COALESCE(d.display_name,c.author_id::text) AS \"authorName\", "
                + "c.body,c.visibility,c.created_at AS \"createdAt\" "
                + "FROM case_comments c LEFT JOIN cabinet_directory d ON d.cabinet_id=c.cabinet_id AND d.user_id=c.author_id "
                + "WHERE c.cabinet_id=? AND c.case_id=? AND (? OR c.visibility='SHARED') ORDER BY c.created_at",
                caller.cabinetId(), caseId, !caller.hasRole("client"));
    }

    @PostMapping("/dossiers/{rawId}/commentaires")
    public Map<String, UUID> comment(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId, @RequestBody CommentInput input) {
        CaseCaller caller = caller(jwt);
        UUID caseId = id(rawId);
        readable(caller, caseId);
        String visibility = caller.hasRole("client") ? "SHARED" : required(input.visibility(), 16);
        if (!List.of("SHARED", "INTERNAL").contains(visibility))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Visibilité invalide");
        UUID commentId = UUID.randomUUID();
        db.update("INSERT INTO case_comments (id,cabinet_id,case_id,author_id,body,visibility) VALUES (?,?,?,?,?,?)",
                commentId, caller.cabinetId(), caseId, caller.userId(), required(input.body(), 5000), visibility);
        return Map.of("id", commentId);
    }

    @GetMapping("/taches")
    public List<Map<String, Object>> tasks(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String status, @RequestParam(required = false) String caseId,
            @RequestParam(required = false) String search, @RequestParam(required = false) String priority,
            @RequestParam(defaultValue = "0") int page) {
        CaseCaller caller = caller(jwt);
        if (caller.hasRole("client")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        String state = status == null ? "" : status;
        if (!List.of("", "OPEN", "DONE").contains(state))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Statut invalide");
        String level = priority == null ? "" : priority;
        if (!List.of("", "LOW", "NORMAL", "HIGH").contains(level))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Priorité invalide");
        String term = "%" + (search == null ? "" : search.trim()) + "%";
        UUID scopedCase = caseId == null || caseId.isBlank() ? null : id(caseId);
        if (scopedCase != null) readable(caller, scopedCase);
        var args = new ArrayList<Object>(List.of(caller.cabinetId(), state, state, state,
                level, level, term, caller.hasRole("cabinet_manager"), caller.userId()));
        String sql = TASK_SELECT + "WHERE t.cabinet_id=? AND (?='' OR (?='OPEN' AND t.completed_at IS NULL) "
                + "OR (?='DONE' AND t.completed_at IS NOT NULL)) AND (?='' OR t.priority=?) "
                + "AND t.title ILIKE ? AND (? OR EXISTS (SELECT 1 FROM case_access_grants g "
                + "WHERE g.case_id=t.case_id AND g.user_id=? AND g.kind='STAFF' AND g.revoked_at IS NULL)) ";
        if (scopedCase != null) {
            sql += "AND t.case_id=? ";
            args.add(scopedCase);
        }
        sql += "ORDER BY t.due_at NULLS LAST,t.id LIMIT 50 OFFSET ?";
        args.add(Math.max(0, page) * 50);
        return db.queryForList(sql, args.toArray());
    }

    @GetMapping("/taches/{rawId}")
    public Map<String, Object> task(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId) {
        CaseCaller caller = caller(jwt);
        if (caller.hasRole("client")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var rows = db.queryForList(TASK_SELECT + "WHERE t.id=? AND t.cabinet_id=?", id(rawId), caller.cabinetId());
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        readable(caller, (UUID) rows.getFirst().get("caseId"));
        return rows.getFirst();
    }

    @PostMapping("/taches")
    public Map<String, UUID> createTask(@AuthenticationPrincipal Jwt jwt, @RequestBody TaskInput input) {
        CaseCaller caller = caller(jwt);
        UUID caseId = id(input.caseId());
        staff(caller, caseId);
        UUID taskId = UUID.randomUUID();
        UUID assignee = id(input.assigneeId());
        if (!validAssignee(caller, caseId, assignee))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Responsable non affecté au dossier");
        String priority = required(input.priority(), 12);
        if (!List.of("LOW", "NORMAL", "HIGH").contains(priority))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Priorité invalide");
        String description = optional(input.description(), 5000);
        db.update("INSERT INTO case_tasks (id,cabinet_id,case_id,title,description,due_at,assignee_id,priority) VALUES (?,?,?,?,?,?,?,?)",
                taskId, caller.cabinetId(), caseId, required(input.title(), 255), description == null ? "" : description,
                input.dueAt(), assignee, priority);
        return Map.of("id", taskId);
    }

    @PostMapping("/taches/{rawId}/terminer")
    public void completeTask(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId) {
        CaseCaller caller = caller(jwt);
        UUID taskId = id(rawId);
        var rows = db.queryForList("SELECT case_id FROM case_tasks WHERE id=? AND cabinet_id=?", taskId, caller.cabinetId());
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        staff(caller, (UUID) rows.getFirst().get("case_id"));
        db.update("UPDATE case_tasks SET completed_at=now() WHERE id=? AND cabinet_id=? AND completed_at IS NULL", taskId, caller.cabinetId());
    }

    @PutMapping("/taches/{rawId}")
    public void updateTask(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId, @RequestBody TaskInput input) {
        CaseCaller caller = caller(jwt);
        UUID taskId = id(rawId);
        var rows = db.queryForList("SELECT case_id FROM case_tasks WHERE id=? AND cabinet_id=?", taskId, caller.cabinetId());
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        UUID caseId = (UUID) rows.getFirst().get("case_id");
        staff(caller, caseId);
        UUID assignee = id(input.assigneeId());
        if (!validAssignee(caller, caseId, assignee))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Responsable non affecté au dossier");
        String priority = required(input.priority(), 12);
        if (!List.of("LOW", "NORMAL", "HIGH").contains(priority))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Priorité invalide");
        String description = optional(input.description(), 5000);
        db.update("UPDATE case_tasks SET title=?,description=?,due_at=?,assignee_id=?,priority=? WHERE id=? AND cabinet_id=?",
                required(input.title(), 255), description == null ? "" : description, input.dueAt(), assignee, priority,
                taskId, caller.cabinetId());
    }

    @DeleteMapping("/taches/{rawId}")
    public void deleteTask(@AuthenticationPrincipal Jwt jwt, @PathVariable String rawId) {
        CaseCaller caller = caller(jwt);
        UUID taskId = id(rawId);
        var rows = db.queryForList("SELECT case_id FROM case_tasks WHERE id=? AND cabinet_id=?", taskId, caller.cabinetId());
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        staff(caller, (UUID) rows.getFirst().get("case_id"));
        db.update("DELETE FROM case_tasks WHERE id=? AND cabinet_id=?", taskId, caller.cabinetId());
    }

    @GetMapping("/tableau-de-bord")
    public Map<String, Object> dashboard(@AuthenticationPrincipal Jwt jwt) {
        CaseCaller caller = caller(jwt);
        if (caller.hasRole("client")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        List<Map<String, Object>> byStatus = db.queryForList("SELECT c.status,count(*) AS total FROM case_records c WHERE c.cabinet_id=? AND "
                + "(? OR EXISTS (SELECT 1 FROM case_access_grants g WHERE g.case_id=c.id AND g.user_id=? "
                + "AND g.kind='STAFF' AND g.revoked_at IS NULL)) GROUP BY c.status",
                caller.cabinetId(), caller.hasRole("cabinet_manager"), caller.userId());
        int overdue = db.queryForObject("SELECT count(*) FROM case_tasks t WHERE t.cabinet_id=? AND t.completed_at IS NULL "
                + "AND t.due_at<now() AND (? OR EXISTS (SELECT 1 FROM case_access_grants g WHERE g.case_id=t.case_id "
                + "AND g.user_id=? AND g.kind='STAFF' AND g.revoked_at IS NULL))", Integer.class,
                caller.cabinetId(), caller.hasRole("cabinet_manager"), caller.userId());
        return Map.of("casesByStatus", byStatus, "overdueTasks", overdue);
    }

    private void history(CaseCaller caller, UUID caseId, String event) {
        db.update("INSERT INTO case_history (id,cabinet_id,case_id,actor_id,event_type) VALUES (?,?,?,?,?)",
                UUID.randomUUID(), caller.cabinetId(), caseId, caller.userId(), event);
    }

    private String clientType(String value) {
        String type = value == null || value.isBlank() ? "UNSPECIFIED" : value;
        if (!List.of("UNSPECIFIED", "COMPANY", "PERSON").contains(type))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nature du client invalide");
        return type;
    }

    private boolean validAssignee(CaseCaller caller, UUID caseId, UUID assignee) {
        Boolean member = db.queryForObject("SELECT EXISTS (SELECT 1 FROM cabinet_directory WHERE cabinet_id=? "
                + "AND user_id=? AND member_role IN ('lawyer','assistant'))", Boolean.class,
                caller.cabinetId(), assignee);
        return Boolean.TRUE.equals(member) && access.allowed(
                new CaseCaller(assignee, caller.cabinetId(), java.util.Set.of("lawyer")), caseId, "CASE_READ");
    }

    public record ClientInput(String name, String email, String phone, String clientType, String ice,
            String registrationNumber, String taxNumber, String address, String city, String representativeName) {}
    public record CaseInput(String title, String description, String clientId, String status) {}
    public record TaskInput(String caseId, String title, String description, java.time.Instant dueAt, String assigneeId, String priority) {}
    public record CommentInput(String body, String visibility) {}
}
