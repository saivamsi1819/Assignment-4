const revokedTokens = require("./revokedTokens");
const supabase = require("./supabaseClient");

async function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            error: "Access token required"
        });
    }

    const token = authHeader.substring(7).trim();

    if (!token) {
        return res.status(401).json({
            error: "Access token required"
        });
    }

    try {
        const { data, error } = await supabase.auth.getUser(token);

        if (error || !data.user) {
            return res.status(401).json({
                error: "Invalid or expired token"
            });
        }

        if (await revokedTokens.isRevoked(token)) {
            return res.status(401).json({ error: "Invalid or expired token" });
        }

        req.user = data.user;
        req.accessToken = token;

        next();

    } catch (err) {
        console.error("Authentication middleware error:", err);

        return res.status(401).json({
            error: "Invalid or expired token"
        });
    }
}

module.exports = authenticateToken;
