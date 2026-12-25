package com.agrorent.backend.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.JwtParser;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Optional;

/**
 * Component responsible for JWT token generation, parsing, and signature validation.
 * Reads JWT_SECRET from environment variables or Spring profile properties without hardcoded defaults in code.
 */
@Component
public class JwtTokenProvider {

    @Value("${JWT_SECRET:${jwt.secret:}}")
    private String jwtSecretEnv;

    // Token validity duration: 24 Hours in milliseconds
    private static final long EXPIRATION_MS = 86400000L;

    private SecretKey secretKey;
    private JwtParser jwtParser;

    @PostConstruct
    public void init() {
        if (jwtSecretEnv == null || jwtSecretEnv.trim().isEmpty()) {
            throw new IllegalStateException(
                "CRITICAL STARTUP ERROR: Environment variable 'JWT_SECRET' is not configured. " +
                "Please set a cryptographically secure secret (minimum 256 bits / 32 characters) using $env:JWT_SECRET before starting the backend."
            );
        }

        byte[] keyBytes = jwtSecretEnv.trim().getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < 32) {
            throw new IllegalStateException(
                "CRITICAL STARTUP ERROR: Environment variable 'JWT_SECRET' must be at least 256 bits (32 bytes / characters) long. " +
                "Current secret length is only " + keyBytes.length + " bytes."
            );
        }

        this.secretKey = Keys.hmacShaKeyFor(keyBytes);
        // JwtParser in JJWT 0.12.x is immutable and thread-safe; build once and reuse across requests.
        this.jwtParser = Jwts.parser()
                .verifyWith(this.secretKey)
                .build();
    }

    public long getExpirationMs() {
        return EXPIRATION_MS;
    }

    /**
     * Generate HMAC-SHA256 signed JWT token for authenticated farmer email.
     */
    public String generateToken(String email) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + EXPIRATION_MS);

        return Jwts.builder()
                .subject(email)
                .issuedAt(now)
                .expiration(expiryDate)
                .signWith(secretKey, Jwts.SIG.HS256)
                .compact();
    }

    /**
     * Parse, verify signature and expiration, and return signed Claims in a single pass.
     * Returns Optional.empty() for null, blank, malformed, expired, or improperly signed tokens.
     */
    public Optional<Claims> parseAndValidateClaims(String token) {
        if (!StringUtils.hasText(token)) {
            return Optional.empty();
        }
        try {
            Claims claims = jwtParser
                    .parseSignedClaims(token)
                    .getPayload();
            return Optional.of(claims);
        } catch (JwtException | IllegalArgumentException e) {
            // Invalid, malformed, or expired token
            return Optional.empty();
        }
    }

    /**
     * Extract subject email from validated JWT token.
     */
    public String getEmailFromToken(String token) {
        return jwtParser
                .parseSignedClaims(token)
                .getPayload()
                .getSubject();
    }

    /**
     * Validate JWT token signature and expiration.
     */
    public boolean validateToken(String token) {
        return parseAndValidateClaims(token).isPresent();
    }
}
