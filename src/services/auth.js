const { z } = require("zod");
const { pool } = require("../database/connection");

const {
    hashPassword,
    verifyPassword,
    validatePassword
} = require("../security/password");

const contactSchema = z.string()
    .trim()
    .min(7)
    .max(254);

function normalizeContact(value) {
    let contact = contactSchema.parse(value);

    if (contact.startsWith("00") && !contact.includes("@")) {
        contact = "+" + contact.slice(2);
    }

    if (contact.includes("@")) {
        return {
            email: z.string().email().parse(contact).toLowerCase(),
            phone: null
        };
    }

    if (!/^\+[1-9][0-9]{6,14}$/.test(contact)) {
        throw new Error("INVALID CONTACT");
    }

    return {
        email: null,
        phone: contact
    };
}

let activePasswordJobs = 0;

async function passwordJob(callback) {
    if (activePasswordJobs >= 2) {
        throw new Error("AUTHENTICATION BUSY");
    }

    activePasswordJobs++;

    try {
        return await callback();
    } finally {
        activePasswordJobs--;
    }
}

async function register(contact,password,invitationCode=null,fullName) {
    const normalized = normalizeContact(contact);

    if (!validatePassword(password)) {
        throw new Error("INVALID PASSWORD");
    }

    const passwordHash = await passwordJob(
        () => hashPassword(password)
    );

    const result = await pool.query(`
        SELECT identity.register_named_member(
            $1,$2,$3,$4,$5
        ) AS id
    `,[
        normalized.email,
        normalized.phone,
        passwordHash,
        invitationCode,
        fullName
    ]);

    return {
        id: result.rows[0].id,
        status: "pending"
    };
}

const dummyHash =
    "scrypt-v1$" +
    "0".repeat(64) +
    "$" +
    "0".repeat(128);

async function login(contact,password) {
    const normalized = normalizeContact(contact);

    if (!validatePassword(password)) {
        return null;
    }

    const result = await pool.query(`
        SELECT *
        FROM identity.get_login_context($1)
    `,[normalized.email || normalized.phone]);

    const user = result.rows[0];

    const valid = await passwordJob(
        () => verifyPassword(
            password,
            user ? user.password_hash : dummyHash
        )
    );

    if (!user || !valid) {
        return null;
    }

    return {
        id: user.id,
        role: user.role,
        status: user.status
    };
}

async function getMember(userId) {
    const result = await pool.query(`
        SELECT m.*,
        CASE
            WHEN m.role='member'
             AND m.status IN ('pending','approved','active')
            THEN identity.member_full_name(m.id)
            ELSE NULL
        END AS full_name
     FROM identity.get_member_context($1) m
    `,[userId]);

    return result.rows[0] || null;
}

module.exports = {
    register,
    login,
    getMember,
    normalizeContact
};
