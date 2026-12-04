package ma.lawflux.cases.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ClientRepository {
    List<ClientRecord> list(UUID cabinetId, String search, String status, int page);
    Optional<ClientRecord> find(UUID cabinetId, UUID clientId);
    boolean existsActive(UUID cabinetId, UUID clientId);
    void create(UUID cabinetId, UUID clientId, ClientDraft draft);
    boolean update(UUID cabinetId, UUID clientId, ClientDraft draft);
    boolean archive(UUID cabinetId, UUID clientId);
}
