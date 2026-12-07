package ma.lawflux.cases.infrastructure;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class CaseHistoryRecorder {
    private final JdbcTemplate jdbc;

    public CaseHistoryRecorder(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public void record(UUID cabinetId, UUID caseId, UUID actorId, String event, String details) {
        // Chef de projet (US-12/US-36) : une seule écriture append-only, dans la transaction métier.
        jdbc.update("INSERT INTO case_history (id,cabinet_id,case_id,actor_id,event_type,details) "
                + "VALUES (?,?,?,?,?,?)", UUID.randomUUID(), cabinetId, caseId, actorId, event,
                details == null ? "" : details);
    }
}
