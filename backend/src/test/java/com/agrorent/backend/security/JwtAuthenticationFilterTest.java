package com.agrorent.backend.security;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.SecretKey;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Date;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class JwtAuthenticationFilterTest {

    private CountingJwtTokenProvider tokenProvider;

    @Mock
    private FilterChain filterChain;

    private JwtAuthenticationFilter jwtAuthenticationFilter;
    private final String validSecret = "AgroRent_Super_Secure_HMAC_SHA256_JWT_Secret_Key_2026_At_Least_32_Bytes!";
    private SecretKey signingKey;

    private static class CountingJwtTokenProvider extends JwtTokenProvider {
        int parseAndValidateCalls = 0;
        int validateTokenCalls = 0;
        int getEmailCalls = 0;

        void resetCounts() {
            parseAndValidateCalls = 0;
            validateTokenCalls = 0;
            getEmailCalls = 0;
        }

        @Override
        public java.util.Optional<io.jsonwebtoken.Claims> parseAndValidateClaims(String token) {
            parseAndValidateCalls++;
            return super.parseAndValidateClaims(token);
        }

        @Override
        public boolean validateToken(String token) {
            validateTokenCalls++;
            return super.validateToken(token);
        }

        @Override
        public String getEmailFromToken(String token) {
            getEmailCalls++;
            return super.getEmailFromToken(token);
        }
    }

    @BeforeEach
    void setUp() {
        SecurityContextHolder.clearContext();
        tokenProvider = new CountingJwtTokenProvider();
        ReflectionTestUtils.setField(tokenProvider, "jwtSecretEnv", validSecret);
        tokenProvider.init();
        signingKey = Keys.hmacShaKeyFor(validSecret.getBytes(StandardCharsets.UTF_8));

        jwtAuthenticationFilter = new JwtAuthenticationFilter(tokenProvider);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Should authenticate valid JWT token in a single parse without duplicate validation")
    void testValidTokenSetsAuthenticationInSingleParse() throws ServletException, IOException {
        String email = "farmer@example.com";
        String validToken = tokenProvider.generateToken(email);

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + validToken);
        MockHttpServletResponse response = new MockHttpServletResponse();

        jwtAuthenticationFilter.doFilterInternal(request, response, filterChain);

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        assertNotNull(auth, "Authentication should be set in SecurityContextHolder");
        assertEquals(email, auth.getPrincipal(), "Principal must be the verified email from token claims");
        assertEquals(email, auth.getName(), "Name must match verified email");
        assertTrue(auth.isAuthenticated(), "Authentication must be marked authenticated");

        // Verify single-pass parsing: parseAndValidateClaims called once; legacy double-parse methods never called
        assertEquals(1, tokenProvider.parseAndValidateCalls, "Token must be parsed exactly once per request");
        assertEquals(0, tokenProvider.validateTokenCalls, "Legacy validateToken() must not be called in filter");
        assertEquals(0, tokenProvider.getEmailCalls, "Legacy getEmailFromToken() must not be called in filter");
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Should continue authenticating existing JWT tokens without farmerId claim")
    void testLegacyTokenWithoutFarmerIdClaimAuthenticates() throws ServletException, IOException {
        String email = "legacy@example.com";
        Date now = new Date();
        String legacyToken = Jwts.builder()
                .subject(email)
                .issuedAt(now)
                .expiration(new Date(now.getTime() + 60_000))
                .signWith(signingKey, Jwts.SIG.HS256)
                .compact();

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + legacyToken);
        MockHttpServletResponse response = new MockHttpServletResponse();

        jwtAuthenticationFilter.doFilterInternal(request, response, filterChain);

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        assertNotNull(auth);
        assertEquals(email, auth.getName());
        assertTrue(auth.isAuthenticated());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Should not authenticate when token is malformed")
    void testMalformedTokenDoesNotSetAuthentication() throws ServletException, IOException {
        String invalidToken = "invalid.tampered.token";

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + invalidToken);
        MockHttpServletResponse response = new MockHttpServletResponse();

        jwtAuthenticationFilter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        assertEquals(1, tokenProvider.parseAndValidateCalls);
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Should not authenticate when token is expired")
    void testExpiredTokenDoesNotSetAuthentication() throws ServletException, IOException {
        Date past = new Date(System.currentTimeMillis() - 10_000);
        String expiredToken = Jwts.builder()
                .subject("expired@example.com")
                .issuedAt(past)
                .expiration(past)
                .signWith(signingKey, Jwts.SIG.HS256)
                .compact();

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + expiredToken);
        MockHttpServletResponse response = new MockHttpServletResponse();

        jwtAuthenticationFilter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Should not authenticate when token signature does not match signing key")
    void testWrongSignatureDoesNotSetAuthentication() throws ServletException, IOException {
        SecretKey otherKey = Keys.hmacShaKeyFor(
                "Completely_Different_Signing_Key_For_Negative_Test_32_Bytes_Plus!".getBytes(StandardCharsets.UTF_8));
        Date now = new Date();
        String forgedToken = Jwts.builder()
                .subject("attacker@example.com")
                .issuedAt(now)
                .expiration(new Date(now.getTime() + 60_000))
                .signWith(otherKey, Jwts.SIG.HS256)
                .compact();

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + forgedToken);
        MockHttpServletResponse response = new MockHttpServletResponse();

        jwtAuthenticationFilter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Should not authenticate when signed token has missing or blank subject")
    void testMissingSubjectDoesNotSetAuthentication() throws ServletException, IOException {
        Date now = new Date();
        String noSubjectToken = Jwts.builder()
                .issuedAt(now)
                .expiration(new Date(now.getTime() + 60_000))
                .signWith(signingKey, Jwts.SIG.HS256)
                .compact();

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + noSubjectToken);
        MockHttpServletResponse response = new MockHttpServletResponse();

        jwtAuthenticationFilter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Should pass through without parsing when Authorization header is absent, empty, or malformed")
    void testMissingOrMalformedBearerHeaderPassesThrough() throws ServletException, IOException {
        String[] headers = {null, "", "Bearer ", "Bearer    ", "Basic dXNlcjpwYXNz", "Token abc.def.ghi"};
        for (String headerValue : headers) {
            SecurityContextHolder.clearContext();
            MockHttpServletRequest request = new MockHttpServletRequest();
            if (headerValue != null) {
                request.addHeader("Authorization", headerValue);
            }
            MockHttpServletResponse response = new MockHttpServletResponse();

            jwtAuthenticationFilter.doFilterInternal(request, response, filterChain);

            assertNull(SecurityContextHolder.getContext().getAuthentication(),
                    "Auth must stay null for header: " + headerValue);
        }

        assertEquals(0, tokenProvider.parseAndValidateCalls);
        verify(filterChain, times(headers.length)).doFilter(any(), any());
    }
}
