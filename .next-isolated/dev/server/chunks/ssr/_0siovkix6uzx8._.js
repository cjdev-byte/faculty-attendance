module.exports = [
"[project]/.next-internal/server/app/login/page/actions.js { ACTIONS_MODULE0 => \"[project]/src/app/login/actions.ts [app-rsc] (ecmascript)\" } [app-rsc] (server actions loader, ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "600e310c72f6fb80be7ecff8e9165e7c560221bbed",
    ()=>__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$app$2f$login$2f$actions$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["loginAction"]
]);
var __TURBOPACK__imported__module__$5b$project$5d2f2e$next$2d$internal$2f$server$2f$app$2f$login$2f$page$2f$actions$2e$js__$7b$__ACTIONS_MODULE0__$3d3e$__$225b$project$5d2f$src$2f$app$2f$login$2f$actions$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$2922$__$7d$__$5b$app$2d$rsc$5d$__$28$server__actions__loader$2c$__ecmascript$29$__$3c$locals$3e$__ = __turbopack_context__.i('[project]/.next-internal/server/app/login/page/actions.js { ACTIONS_MODULE0 => "[project]/src/app/login/actions.ts [app-rsc] (ecmascript)" } [app-rsc] (server actions loader, ecmascript) <locals>');
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$app$2f$login$2f$actions$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/app/login/actions.ts [app-rsc] (ecmascript)");
}),
"[project]/.next-internal/server/app/login/page/actions.js { ACTIONS_MODULE0 => \"[project]/src/app/login/actions.ts [app-rsc] (ecmascript)\" } [app-rsc] (server actions loader, ecmascript) <locals>", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([]);
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$app$2f$login$2f$actions$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/app/login/actions.ts [app-rsc] (ecmascript)");
;
}),
"[project]/src/app/login/actions.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

/* __next_internal_action_entry_do_not_use__ [{"00e4b609ee5c753cc8c77bfa5e129dada5b813f870":{"name":"logoutAction"},"6006ff006add1f789e723a8aa1baad2736ad4f8925":{"name":"changePasswordAction"},"600e310c72f6fb80be7ecff8e9165e7c560221bbed":{"name":"loginAction"}},"src/app/login/actions.ts",""] */ __turbopack_context__.s([
    "changePasswordAction",
    ()=>changePasswordAction,
    "loginAction",
    ()=>loginAction,
    "logoutAction",
    ()=>logoutAction
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$server$2d$reference$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/build/webpack/loaders/next-flight-loader/server-reference.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/headers.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$api$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$locals$3e$__ = __turbopack_context__.i("[project]/node_modules/next/dist/api/navigation.react-server.js [app-rsc] (ecmascript) <locals>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/client/components/navigation.react-server.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$prisma$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/prisma.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/auth.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/session.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$audit$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/audit.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$login$2d$security$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/login-security.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$action$2d$validate$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/build/webpack/loaders/next-flight-loader/action-validate.js [app-rsc] (ecmascript)");
;
;
;
;
;
;
;
;
// Used only to keep failed lookups from being measurably faster than a bcrypt
// comparison. It is never accepted as a valid password.
const DUMMY_PASSWORD_HASH = "$2a$10$F/XWpFwmc.flkUVeBhEYOuMmlQM156oJb8N3at6To15eNze8VsFS.";
async function loginKeys(username) {
    const requestHeaders = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["headers"])();
    const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
    const ip = forwarded || requestHeaders.get("x-real-ip")?.trim() || "unknown";
    return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$login$2d$security$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["loginAttemptKeys"])(username, ip.slice(0, 100));
}
async function loginAction(_prev, formData) {
    const username = String(formData.get("username") || "").trim();
    const password = String(formData.get("password") || "");
    if (!username || !password) return {
        error: "Enter your username and password."
    };
    const keys = await loginKeys(username);
    try {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$login$2d$security$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["assertLoginAllowed"])(keys);
    } catch (error) {
        if (error instanceof __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$login$2d$security$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["LoginThrottledError"]) return {
            error: error.publicMessage
        };
        throw error;
    }
    const user = await __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$prisma$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["prisma"].user.findUnique({
        where: {
            username
        }
    });
    if (!user || !user.active) {
        await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["verifyPassword"])(password, DUMMY_PASSWORD_HASH);
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$login$2d$security$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["recordFailedLogin"])(keys);
        return {
            error: "Invalid username or password."
        };
    }
    const ok = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["verifyPassword"])(password, user.passwordHash);
    if (!ok) {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$login$2d$security$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["recordFailedLogin"])(keys);
        await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$audit$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["writeAudit"])(user.id, "login.failed", `Failed sign-in for ${user.username} from ${keys.find((k)=>k.startsWith("ip:")) ?? "unknown"}.`);
        return {
            error: "Invalid username or password."
        };
    }
    (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$login$2d$security$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["clearLoginFailures"])(keys);
    await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["createSessionCookie"])(user.id, user.passwordHash);
    await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$audit$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["writeAudit"])(user.id, "login", `User ${user.username} signed in`);
    if (user.mustChangePassword) (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/change-password");
    (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/dashboard");
}
async function logoutAction() {
    const user = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["getPasswordChangeUser"])();
    if (user) await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$audit$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["writeAudit"])(user.id, "logout", `User ${user.username} signed out`);
    await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["destroySession"])();
    (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/login");
}
async function changePasswordAction(_prev, formData) {
    const user = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["getPasswordChangeUser"])();
    if (!user) (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/login");
    const current = String(formData.get("current") || "");
    const next = String(formData.get("next") || "");
    const confirm = String(formData.get("confirm") || "");
    if (next.length < 8) return {
        error: "New password must be at least 8 characters."
    };
    if (next !== confirm) return {
        error: "New passwords do not match."
    };
    const record = await __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$prisma$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["prisma"].user.findUnique({
        where: {
            id: user.id
        }
    });
    if (!record) (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/login");
    const ok = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["verifyPassword"])(current, record.passwordHash);
    if (!ok) return {
        error: "Current password is incorrect."
    };
    const passwordHash = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["hashPassword"])(next);
    await __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$prisma$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["prisma"].user.update({
        where: {
            id: user.id
        },
        data: {
            passwordHash,
            mustChangePassword: false
        }
    });
    // Keep the current browser signed in with a token bound to the new hash;
    // every other session issued for the old password stops working.
    await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["createSessionCookie"])(user.id, passwordHash);
    await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$audit$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["writeAudit"])(user.id, "change_password", `User ${user.username} changed password`);
    (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/dashboard");
}
;
(0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$action$2d$validate$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["ensureServerEntryExports"])([
    loginAction,
    logoutAction,
    changePasswordAction
]);
(0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$server$2d$reference$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["registerServerReference"])(loginAction, "600e310c72f6fb80be7ecff8e9165e7c560221bbed", null);
(0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$server$2d$reference$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["registerServerReference"])(logoutAction, "00e4b609ee5c753cc8c77bfa5e129dada5b813f870", null);
(0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$server$2d$reference$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["registerServerReference"])(changePasswordAction, "6006ff006add1f789e723a8aa1baad2736ad4f8925", null);
}),
"[project]/src/lib/audit.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "writeAudit",
    ()=>writeAudit
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$prisma$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/prisma.ts [app-rsc] (ecmascript)");
;
async function writeAudit(userId, action, details) {
    try {
        await __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$prisma$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["prisma"].auditLog.create({
            data: {
                userId,
                action,
                details: details ?? null
            }
        });
        return true;
    } catch (error) {
        console.error("[audit] Failed to write audit log:", {
            userId,
            action,
            error
        });
        return false;
    }
}
}),
"[project]/src/lib/auth.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "hashPassword",
    ()=>hashPassword,
    "verifyPassword",
    ()=>verifyPassword
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$bcryptjs$2f$index$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/bcryptjs/index.js [app-rsc] (ecmascript)");
;
async function hashPassword(password) {
    return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$bcryptjs$2f$index$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["default"].hash(password, 10);
}
async function verifyPassword(password, hash) {
    return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$bcryptjs$2f$index$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["default"].compare(password, hash);
}
}),
"[project]/src/lib/login-security.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "LoginThrottledError",
    ()=>LoginThrottledError,
    "assertLoginAllowed",
    ()=>assertLoginAllowed,
    "clearLoginFailures",
    ()=>clearLoginFailures,
    "loginAttemptKeys",
    ()=>loginAttemptKeys,
    "recordFailedLogin",
    ()=>recordFailedLogin,
    "resetLoginFailures",
    ()=>resetLoginFailures,
    "resolveLoginSecurityOptions",
    ()=>resolveLoginSecurityOptions
]);
const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_TRACKED_AGE_MS = 60 * 60 * 1000;
// In-process state is sufficient for the self-hosted single-node deployment.
// It is deliberately not persisted: lockouts expire with the configured window
// and a restart never leaves an account locked indefinitely.
const buckets = new Map();
class LoginThrottledError extends Error {
    retryAfterSeconds;
    constructor(retryAfterMs){
        super("Too many failed sign-in attempts.");
        this.name = "LoginThrottledError";
        this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
    }
    get publicMessage() {
        if (this.retryAfterSeconds < 60) {
            return `Too many failed sign-in attempts. Try again in ${this.retryAfterSeconds} second${this.retryAfterSeconds === 1 ? "" : "s"}.`;
        }
        const minutes = Math.ceil(this.retryAfterSeconds / 60);
        return `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
    }
}
function positiveInt(value, fallback) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
function resolveLoginSecurityOptions(env = process.env) {
    return {
        maxAttempts: positiveInt(env.LOGIN_MAX_ATTEMPTS, DEFAULT_MAX_ATTEMPTS),
        windowMs: positiveInt(env.LOGIN_WINDOW_MS, DEFAULT_WINDOW_MS),
        lockoutMs: positiveInt(env.LOGIN_LOCKOUT_MS, DEFAULT_LOCKOUT_MS)
    };
}
function loginAttemptKeys(username, ip) {
    return [
        `user:${username.trim().toLowerCase()}`,
        `ip:${ip.trim() || "unknown"}`
    ];
}
function pruneBuckets(now) {
    for (const [key, bucket] of buckets){
        if (now >= bucket.lockedUntil && now - bucket.firstAt >= MAX_TRACKED_AGE_MS) {
            buckets.delete(key);
        }
    }
}
function assertLoginAllowed(keys, now = Date.now(), options = resolveLoginSecurityOptions()) {
    pruneBuckets(now);
    for (const key of keys){
        const bucket = buckets.get(key);
        if (!bucket) continue;
        if (now - bucket.firstAt >= options.windowMs && now >= bucket.lockedUntil) {
            buckets.delete(key);
            continue;
        }
        if (bucket.lockedUntil > now) {
            throw new LoginThrottledError(bucket.lockedUntil - now);
        }
    }
}
function recordFailedLogin(keys, now = Date.now(), options = resolveLoginSecurityOptions()) {
    pruneBuckets(now);
    for (const key of keys){
        const bucket = buckets.get(key);
        if (!bucket || now - bucket.firstAt >= options.windowMs) {
            buckets.set(key, {
                count: 1,
                firstAt: now,
                lockedUntil: 0
            });
            continue;
        }
        bucket.count += 1;
        if (bucket.count >= options.maxAttempts) {
            bucket.lockedUntil = now + options.lockoutMs;
        }
    }
}
function clearLoginFailures(keys) {
    for (const key of keys)buckets.delete(key);
}
function resetLoginFailures() {
    buckets.clear();
}
}),
"[project]/src/lib/prisma.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "prisma",
    ()=>prisma
]);
var __TURBOPACK__imported__module__$5b$externals$5d2f40$prisma$2f$client__$5b$external$5d$__$2840$prisma$2f$client$2c$__cjs$2c$__$5b$project$5d2f$node_modules$2f40$prisma$2f$client$29$__ = __turbopack_context__.i("[externals]/@prisma/client [external] (@prisma/client, cjs, [project]/node_modules/@prisma/client)");
;
const globalForPrisma = /*TURBOPACK member replacement*/ __turbopack_context__.g;
const prisma = globalForPrisma.prisma ?? new __TURBOPACK__imported__module__$5b$externals$5d2f40$prisma$2f$client__$5b$external$5d$__$2840$prisma$2f$client$2c$__cjs$2c$__$5b$project$5d2f$node_modules$2f40$prisma$2f$client$29$__["PrismaClient"]({
    log: ("TURBOPACK compile-time truthy", 1) ? [
        'query',
        'error',
        'warn'
    ] : "TURBOPACK unreachable"
});
if ("TURBOPACK compile-time truthy", 1) globalForPrisma.prisma = prisma;
}),
"[project]/src/lib/session-policy.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "canUseAppWithSession",
    ()=>canUseAppWithSession,
    "passwordChangeRequiredMessage",
    ()=>passwordChangeRequiredMessage
]);
function canUseAppWithSession(user) {
    return !!user && !user.mustChangePassword;
}
function passwordChangeRequiredMessage() {
    return "You must change your temporary password before continuing.";
}
}),
"[project]/src/lib/session-secret.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "resolveSessionSecret",
    ()=>resolveSessionSecret
]);
const MIN_SECRET_LENGTH = 16;
const FORBIDDEN_SECRETS = new Set([
    "dev-insecure-secret-change-me"
]);
function resolveSessionSecret(env = process.env) {
    const configured = env.SESSION_SECRET || env.NEXTAUTH_SECRET;
    const secret = typeof configured === "string" ? configured.trim() : "";
    if (!secret) {
        throw new Error("SESSION_SECRET (or NEXTAUTH_SECRET) is required. Set a strong random value before starting the app.");
    }
    if (secret.length < MIN_SECRET_LENGTH) {
        throw new Error(`SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
    }
    if (FORBIDDEN_SECRETS.has(secret)) {
        throw new Error("SESSION_SECRET is using a known insecure value. Choose a different secret.");
    }
    return secret;
}
}),
"[project]/src/lib/session.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "assertPermission",
    ()=>assertPermission,
    "createSessionCookie",
    ()=>createSessionCookie,
    "destroySession",
    ()=>destroySession,
    "getCurrentUser",
    ()=>getCurrentUser,
    "getPasswordChangeUser",
    ()=>getPasswordChangeUser,
    "hasPermission",
    ()=>hasPermission,
    "requirePermission",
    ()=>requirePermission,
    "requireUser",
    ()=>requireUser
]);
var __TURBOPACK__imported__module__$5b$externals$5d2f$crypto__$5b$external$5d$__$28$crypto$2c$__cjs$29$__ = __turbopack_context__.i("[externals]/crypto [external] (crypto, cjs)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/headers.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$api$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$locals$3e$__ = __turbopack_context__.i("[project]/node_modules/next/dist/api/navigation.react-server.js [app-rsc] (ecmascript) <locals>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/client/components/navigation.react-server.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$prisma$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/prisma.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2d$policy$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/session-policy.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2d$secret$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/session-secret.ts [app-rsc] (ecmascript)");
;
;
;
;
;
;
const COOKIE_NAME = "fa_session";
const MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours
function secret() {
    return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2d$secret$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["resolveSessionSecret"])();
}
function sign(payload) {
    return __TURBOPACK__imported__module__$5b$externals$5d2f$crypto__$5b$external$5d$__$28$crypto$2c$__cjs$29$__["default"].createHmac("sha256", secret()).update(payload).digest("base64url");
}
/** A non-reversible fingerprint of the current password hash. */ function passwordVersion(passwordHash) {
    return __TURBOPACK__imported__module__$5b$externals$5d2f$crypto__$5b$external$5d$__$28$crypto$2c$__cjs$29$__["default"].createHash("sha256").update(passwordHash).digest("base64url").slice(0, 24);
}
function createToken(userId, passwordHash) {
    const payload = Buffer.from(JSON.stringify({
        uid: userId,
        exp: Date.now() + MAX_AGE_SECONDS * 1000,
        pv: passwordVersion(passwordHash)
    })).toString("base64url");
    return `${payload}.${sign(payload)}`;
}
function readToken(token) {
    const [payload, signature] = token.split(".");
    if (!payload || !signature) return null;
    const expected = sign(payload);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !__TURBOPACK__imported__module__$5b$externals$5d2f$crypto__$5b$external$5d$__$28$crypto$2c$__cjs$29$__["default"].timingSafeEqual(a, b)) return null;
    try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        if (!Number.isInteger(data.uid) || data.uid <= 0) return null;
        if (!data.exp || data.exp < Date.now()) return null;
        if (typeof data.pv !== "string" || !data.pv) return null;
        return data;
    } catch  {
        return null;
    }
}
function isSecureCookie() {
    const configured = process.env.SESSION_COOKIE_SECURE;
    if (configured === "true") return true;
    if (configured === "false") return false;
    return ("TURBOPACK compile-time value", "development") === "production";
}
async function createSessionCookie(userId, passwordHash) {
    const store = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["cookies"])();
    store.set(COOKIE_NAME, createToken(userId, passwordHash), {
        httpOnly: true,
        sameSite: "lax",
        secure: isSecureCookie(),
        path: "/",
        maxAge: MAX_AGE_SECONDS
    });
}
async function destroySession() {
    const store = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["cookies"])();
    store.delete(COOKIE_NAME);
}
async function loadUser(userId, expectedPasswordVersion) {
    const user = await __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$prisma$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["prisma"].user.findUnique({
        where: {
            id: userId
        },
        include: {
            userRoles: {
                include: {
                    role: {
                        include: {
                            rolePermissions: {
                                include: {
                                    permission: true
                                }
                            }
                        }
                    }
                }
            }
        }
    });
    if (!user || !user.active) return null;
    // A password change or administrator reset rewrites passwordHash, so tokens
    // issued before that write stop resolving immediately.
    if (expectedPasswordVersion && passwordVersion(user.passwordHash) !== expectedPasswordVersion) {
        return null;
    }
    const roles = user.userRoles.map((ur)=>ur.role.name);
    const permissions = Array.from(new Set(user.userRoles.flatMap((ur)=>ur.role.rolePermissions.map((rp)=>rp.permission.name))));
    return {
        id: user.id,
        name: user.name,
        username: user.username,
        active: user.active,
        mustChangePassword: user.mustChangePassword,
        roles,
        permissions
    };
}
async function readCurrentUser() {
    const store = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["cookies"])();
    const token = store.get(COOKIE_NAME)?.value;
    if (!token) return null;
    const payload = readToken(token);
    if (!payload) return null;
    return loadUser(payload.uid, payload.pv);
}
async function getCurrentUser() {
    const user = await readCurrentUser();
    return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2d$policy$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["canUseAppWithSession"])(user) ? user : null;
}
async function getPasswordChangeUser() {
    return readCurrentUser();
}
async function requireUser() {
    const user = await getPasswordChangeUser();
    if (!user) (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/login");
    if (!(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2d$policy$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["canUseAppWithSession"])(user)) (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/change-password");
    return user;
}
function hasPermission(user, permission) {
    return !!user && user.permissions.includes(permission);
}
async function requirePermission(permission) {
    const user = await requireUser();
    if (!hasPermission(user, permission)) {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/dashboard?denied=1");
    }
    return user;
}
async function assertPermission(permission) {
    const user = await getPasswordChangeUser();
    if (!user) throw new Error("Not authenticated");
    if (!(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2d$policy$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["canUseAppWithSession"])(user)) throw new Error((0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$session$2d$policy$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["passwordChangeRequiredMessage"])());
    if (!hasPermission(user, permission)) throw new Error("Not authorized");
    return user;
}
}),
];

//# sourceMappingURL=_0siovkix6uzx8._.js.map