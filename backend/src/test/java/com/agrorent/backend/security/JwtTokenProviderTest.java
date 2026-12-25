package com.agrorent.backend.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtParser;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.*;

class JwtTokenProviderTest {

    private JwtTokenProvider jwtTokenProvider;
    private final String validSecret = "AgroRent_Super_Secure_HMAC_SHA256_JWT_Secret_Key_2026_At_Least_32_Bytes!";

    @BeforeEach
    void setUp() {
        jwtTokenProvider = new JwtTokenProvider();
        ReflectionTestUtils.setField(jwtTokenProvider, "jwtSecretEnv", validSecret);
        jwtTokenProvider.init();
    }

    @Test
    @DisplayName("Should generate valid token and extract subject email")
    void testGenerateTokenAndExtractEmail() {
        String email = "farmer.test@agrorent.com";
        String token = jwtTokenProvider.generateToken(email);

        assertNotNull(token);
        assertTrue(jwtTokenProvider.validateToken(token));
        assertEquals(email, jwtTokenProvider.getEmailFromToken(token));

        Optional<Claims> claims = jwtTokenProvider.parseAndValidateClaims(token);
        assertTrue(claims.isPresent());
        assertEquals(email, claims.get().getSubject());
    }

    @Test
    @DisplayName("Should reuse a single thread-safe JwtParser instance across calls and threads")
    void testJwtParserReusedConcurrently() throws Exception {
        JwtParser parserBefore = (JwtParser) ReflectionTestUtils.getField(jwtTokenProvider, "jwtParser");
        assertNotNull(parserBefore);

        int threads = 8;
        int iterationsPerThread = 100;
        ExecutorService executor = Executors.newFixedThreadPool(threads);
        try {
            List<Callable<Boolean>> tasks = new ArrayList<>();
            for (int t = 0; t < threads; t++) {
                String expectedEmail = "farmer" + t + "@agrorent.com";
                String token = jwtTokenProvider.generateToken(expectedEmail);
                tasks.add(() -> {
                    for (int i = 0; i < iterationsPerThread; i++) {
                        Optional<Claims> claims = jwtTokenProvider.parseAndValidateClaims(token);
                        if (claims.isEmpty() || !expectedEmail.equals(claims.get().getSubject())) {
                            return false;
                        }
                    }
                    return true;
                });
            }

            List<Future<Boolean>> results = executor.invokeAll(tasks);
            for (Future<Boolean> future : results) {
                assertTrue(future.get());
            }
        } finally {
            executor.shutdown();
        }

        JwtParser parserAfter = (JwtParser) ReflectionTestUtils.getField(jwtTokenProvider, "jwtParser");
        assertSame(parserBefore, parserAfter, "JwtParser instance must be reused across requests");
    }

    @Test
    @DisplayName("Should fail startup if JWT secret is missing or shorter than 256 bits")
    void testShortSecretValidation() {
        JwtTokenProvider providerMissing = new JwtTokenProvider();
        ReflectionTestUtils.setField(providerMissing, "jwtSecretEnv", "");
        IllegalStateException exMissing = assertThrows(IllegalStateException.class, providerMissing::init);
        assertTrue(exMissing.getMessage().contains("not configured"));

        JwtTokenProvider providerShort = new JwtTokenProvider();
        ReflectionTestUtils.setField(providerShort, "jwtSecretEnv", "too-short-secret");
        IllegalStateException exShort = assertThrows(IllegalStateException.class, providerShort::init);
        assertTrue(exShort.getMessage().contains("256 bits"));
        assertFalse(exShort.getMessage().contains("too-short-secret"));
    }

    @Test
    @DisplayName("Should reject invalid, blank, or tampered tokens")
    void testValidateInvalidToken() {
        assertFalse(jwtTokenProvider.validateToken("invalid.jwt.signature"));
        assertTrue(jwtTokenProvider.parseAndValidateClaims(null).isEmpty());
        assertTrue(jwtTokenProvider.parseAndValidateClaims("").isEmpty());
        assertTrue(jwtTokenProvider.parseAndValidateClaims("   ").isEmpty());
    }

    @Test
    @DisplayName("Should reject token signed with a different key")
    void testRejectWrongSignature() {
        SecretKey otherKey = Keys.hmacShaKeyFor(
                "Another_Completely_Different_Secret_Key_At_Least_32_Bytes_Long!".getBytes(StandardCharsets.UTF_8));
        Date now = new Date();
        String forged = Jwts.builder()
                .subject("farmer@agrorent.com")
                .issuedAt(now)
                .expiration(new Date(now.getTime() + 60_000))
                .signWith(otherKey, Jwts.SIG.HS256)
                .compact();

        assertTrue(jwtTokenProvider.parseAndValidateClaims(forged).isEmpty());
        assertFalse(jwtTokenProvider.validateToken(forged));
    }

    @Test
    @DisplayName("Should reject expired token")
    void testValidateExpiredToken() {
        SecretKey key = Keys.hmacShaKeyFor(validSecret.getBytes(StandardCharsets.UTF_8));
        Date now = new Date();
        Date past = new Date(now.getTime() - 10000); // 10 seconds ago

        String expiredToken = Jwts.builder()
                .subject("farmer.expired@agrorent.com")
                .issuedAt(past)
                .expiration(past)
                .signWith(key, Jwts.SIG.HS256)
                .compact();

        assertFalse(jwtTokenProvider.validateToken(expiredToken));
        assertTrue(jwtTokenProvider.parseAndValidateClaims(expiredToken).isEmpty());
    }
}
