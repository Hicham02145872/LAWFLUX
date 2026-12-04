package ma.lawflux.cases.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import ma.lawflux.cases.domain.ClientDraft;
import ma.lawflux.cases.domain.ClientRecord;
import ma.lawflux.cases.domain.ClientRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcClientRepository implements ClientRepository {
    private static final String FIELDS = "id,name,email,phone,client_type,ice,registration_number,tax_number,"
            + "address,city,representative_name,archived_at";
    private final JdbcTemplate jdbc;

    public JdbcClientRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override
    public List<ClientRecord> list(UUID cabinetId, String search, String status, int page) {
        String term = "%" + (search == null ? "" : search.trim()) + "%";
        return jdbc.query("SELECT " + FIELDS + " FROM clients WHERE cabinet_id=? "
                + "AND (name ILIKE ? OR email ILIKE ? OR ice ILIKE ? OR registration_number ILIKE ? "
                + "OR tax_number ILIKE ?) "
                + "AND (?='' OR (?='ACTIVE' AND archived_at IS NULL) OR (?='ARCHIVED' AND archived_at IS NOT NULL)) "
                + "ORDER BY name,id LIMIT 50 OFFSET ?", JdbcClientRepository::map,
                cabinetId, term, term, term, term, term, status, status, status, Math.max(0L, (long) page) * 50L);
    }

    @Override
    public Optional<ClientRecord> find(UUID cabinetId, UUID clientId) {
        return jdbc.query("SELECT " + FIELDS + " FROM clients WHERE cabinet_id=? AND id=?",
                JdbcClientRepository::map, cabinetId, clientId).stream().findFirst();
    }

    @Override
    public boolean existsActive(UUID cabinetId, UUID clientId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM clients "
                + "WHERE cabinet_id=? AND id=? AND archived_at IS NULL)", Boolean.class, cabinetId, clientId));
    }

    @Override
    public void create(UUID cabinetId, UUID clientId, ClientDraft draft) {
        jdbc.update("INSERT INTO clients (id,cabinet_id,name,email,phone,client_type,ice,registration_number,"
                + "tax_number,address,city,representative_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                clientId, cabinetId, draft.name(), draft.email(), draft.phone(), draft.clientType(), draft.ice(),
                draft.registrationNumber(), draft.taxNumber(), draft.address(), draft.city(), draft.representativeName());
    }

    @Override
    public boolean update(UUID cabinetId, UUID clientId, ClientDraft draft) {
        return jdbc.update("UPDATE clients SET name=?,email=?,phone=?,client_type=?,ice=?,registration_number=?,"
                + "tax_number=?,address=?,city=?,representative_name=? "
                + "WHERE id=? AND cabinet_id=? AND archived_at IS NULL",
                draft.name(), draft.email(), draft.phone(), draft.clientType(), draft.ice(), draft.registrationNumber(),
                draft.taxNumber(), draft.address(), draft.city(), draft.representativeName(), clientId, cabinetId) > 0;
    }

    @Override
    public boolean archive(UUID cabinetId, UUID clientId) {
        return jdbc.update("UPDATE clients SET archived_at=now() WHERE id=? AND cabinet_id=? AND archived_at IS NULL",
                clientId, cabinetId) > 0;
    }

    private static ClientRecord map(ResultSet rs, int row) throws SQLException {
        Timestamp archived = rs.getTimestamp("archived_at");
        return new ClientRecord(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("email"),
                rs.getString("phone"), rs.getString("client_type"), rs.getString("ice"),
                rs.getString("registration_number"), rs.getString("tax_number"), rs.getString("address"),
                rs.getString("city"), rs.getString("representative_name"), archived == null ? null : archived.toInstant());
    }
}
