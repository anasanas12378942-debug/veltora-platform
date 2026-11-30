"use strict";

const { adminPool } = require("../database/admin-connection");

const {
    decryptSecret
} = require("../security/totp-encryption");

const {
    verifyCode
} = require("../security/totp");

async function getMfaContext(userId) {

    const result = await adminPool.query(`
        SELECT *
        FROM identity.get_admin_mfa_context($1)
    `,[userId]);

    if (result.rows.length !== 1) {
        return null;
    }

    return result.rows[0];
}

async function verifyAdminMfa(userId,code) {

    if (
        typeof code !== "string" ||
        !/^[0-9]{6}$/.test(code)
    ) {
        return false;
    }

    const context = await getMfaContext(userId);

    if (
        !context ||
        context.status !== "active" ||
        context.encryption_key_version !== 1
    ) {
        return false;
    }

    const secret = decryptSecret(
        context.encrypted_secret,
        userId,
        context.method_id
    );

    const previousStep =
        context.last_accepted_step === null
            ? null
            : BigInt(context.last_accepted_step);

    const acceptedStep = verifyCode(
        secret,
        code,
        Date.now(),
        previousStep
    );

    if (acceptedStep === null) {
        return false;
    }

    const result = await adminPool.query(`
        SELECT identity.accept_admin_mfa_step(
            $1,$2,$3
        ) AS accepted
    `,[
        userId,
        context.method_id,
        acceptedStep.toString()
    ]);

    return result.rows[0]?.accepted === true;
}

module.exports = {
    getMfaContext,
    verifyAdminMfa
};