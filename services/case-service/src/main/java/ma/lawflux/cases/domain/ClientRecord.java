package ma.lawflux.cases.domain;

import java.time.Instant;
import java.util.UUID;

public record ClientRecord(UUID id, String name, String email, String phone, String clientType,
        String ice, String registrationNumber, String taxNumber, String address, String city,
        String representativeName, Instant archivedAt) {}
