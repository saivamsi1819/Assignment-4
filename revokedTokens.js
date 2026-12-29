const crypto = require("node:crypto");
const { pool } = require("./db");

function hashToken(token) {
    return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

async function isRevoked(token) {
    const tokenHash = hashToken(token);
    const result = await pool.query(
        "SELECT 1 FROM revoked_access_tokens WHERE token_hash = $1 AND status = 'revoked' AND expires_at > NOW()",
        [tokenHash]
    );
    return result.rowCount > 0;
}

async function revoke(token, expiresAt) {
    const tokenHash = hashToken(token);
    const result = await pool.query(
        `INSERT INTO revoked_access_tokens (token_hash, expires_at)
         VALUES ($1, $2)
         ON CONFLICT (token_hash) DO NOTHING
         RETURNING token_hash`,
        [tokenHash, expiresAt]
    );
    return result.rowCount > 0;
}

async function reserve(token, expiresAt) {
    const tokenHash = hashToken(token);
    await pool.query(
        `INSERT INTO revoked_access_tokens (token_hash, expires_at, status)
         VALUES ($1, $2, 'pending')
         ON CONFLICT (token_hash) DO UPDATE
         SET expires_at = EXCLUDED.expires_at, status = 'pending', revoked_at = NULL
         WHERE revoked_access_tokens.status = 'pending' OR revoked_access_tokens.expires_at <= NOW()`,
        [tokenHash, expiresAt]
    );
    const result = await pool.query(
        "SELECT status FROM revoked_access_tokens WHERE token_hash = $1",
        [tokenHash]
    );
    return result.rows[0]?.status === "pending";
}

async function markRevoked(token) {
    await pool.query(
        "UPDATE revoked_access_tokens SET status = 'revoked', revoked_at = NOW() WHERE token_hash = $1",
        [hashToken(token)]
    );
}

async function clearPending(token) {
    await pool.query(
        "DELETE FROM revoked_access_tokens WHERE token_hash = $1 AND status = 'pending'",
        [hashToken(token)]
    );
}

module.exports = { hashToken, isRevoked, revoke, reserve, markRevoked, clearPending };
