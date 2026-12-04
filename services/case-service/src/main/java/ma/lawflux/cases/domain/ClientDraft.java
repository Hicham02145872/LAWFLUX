package ma.lawflux.cases.domain;

public record ClientDraft(String name, String email, String phone, String clientType, String ice,
        String registrationNumber, String taxNumber, String address, String city, String representativeName) {}
