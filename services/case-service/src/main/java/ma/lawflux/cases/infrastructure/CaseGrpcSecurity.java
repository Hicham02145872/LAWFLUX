package ma.lawflux.cases.infrastructure;

import ma.lawflux.contracts.platform.v1.ServiceProbeGrpc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.grpc.server.GlobalServerInterceptor;
import org.springframework.grpc.server.security.AuthenticationProcessInterceptor;
import org.springframework.grpc.server.security.GrpcSecurity;
import org.springframework.security.config.Customizer;

@Configuration(proxyBeanMethods = false)
class CaseGrpcSecurity {
    @Bean
    @GlobalServerInterceptor
    AuthenticationProcessInterceptor caseGrpcAuthentication(GrpcSecurity grpc) throws Exception {
        // Keep the technical probe reachable; every business gRPC call still requires a JWT.
        return grpc.authorizeRequests(requests -> requests
                    .methods(ServiceProbeGrpc.getPingMethod().getFullMethodName()).permitAll()
                    .allRequests().authenticated())
                .oauth2ResourceServer(oauth2 -> oauth2.jwt(Customizer.withDefaults()))
                .build();
    }
}
