const dotenv = require("dotenv");
const { Pool } = require("pg");

// --------------------------------------------------
// Load environment variables from .env
// --------------------------------------------------

dotenv.config();

// --------------------------------------------------
// Check DATABASE_URL
// --------------------------------------------------

if (!process.env.DATABASE_URL) {
    throw new Error(
        "Missing DATABASE_URL. Create a .env file using .env.example."
    );
}

// --------------------------------------------------
// Create PostgreSQL connection pool
// --------------------------------------------------

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
});

// --------------------------------------------------
// Initialize database
// --------------------------------------------------

async function initDatabase() {
    // Create tasks table if it does not already exist
    await pool.query(`
        CREATE TABLE IF NOT EXISTS tasks (
            id SERIAL PRIMARY KEY,
            title TEXT,
            done BOOLEAN
        );
    `);

    // Check whether the table already contains tasks
    const result = await pool.query(`
        SELECT * FROM tasks;
    `);

    // Seed only when the table is empty
    if (result.rowCount === 0) {
        await pool.query(`
            INSERT INTO tasks (title, done)
            VALUES
                ('do flyrank assignment', false),
                ('do leetcode problems', false),
                ('do codeforces problems', false);
        `);

        console.log("Database initialized with seed tasks.");
    } else {
        console.log("Database already contains tasks. Skipping seed.");
    }
}

// --------------------------------------------------

module.exports = {
    pool,
    initDatabase,
};

// ◇ injected env (1) from .env

// is actually a success/info message saying that 1 environment variable was loaded from your .env file.