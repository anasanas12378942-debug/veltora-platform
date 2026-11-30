const { adminPool: pool } = require("../database/admin-connection");

const {
    verifyPassword,
    validatePassword
} = require("../security/password");

const {
    normalizeContact
} = require("./auth");

const dummyHash =
    "scrypt-v1$" +
    "0".repeat(64) +
    "$" +
    "0".repeat(128);

let activeJobs = 0;

async function loginAdmin(contact,password) {

    const normalized = normalizeContact(contact);

    if (!validatePassword(password)) {
        return null;
    }

    if (activeJobs >= 1) {
        throw new Error("AUTHENTICATION BUSY");
    }

    activeJobs++;

    try {

        const result = await pool.query(`
            SELECT *
            FROM identity.get_admin_login_context($1)
        `,[
            normalized.email || normalized.phone
        ]);

        const admin = result.rows[0];

        const valid = await verifyPassword(
            password,
            admin ? admin.password_hash : dummyHash
        );

        if (!admin || !valid) {
            return null;
        }

        return {
            id:admin.id,
            role:admin.role,
            status:admin.status
        };

    } finally {
        activeJobs--;
    }
}

async function getAdmin(userId) {

    const result = await pool.query(`
        SELECT *
        FROM identity.get_admin_context($1)
    `,[userId]);

    return result.rows[0] || null;
}

module.exports = {
    loginAdmin,
    getAdmin
};
