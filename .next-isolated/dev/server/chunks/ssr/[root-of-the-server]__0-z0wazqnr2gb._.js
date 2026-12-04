module.exports = [
"[externals]/next/dist/compiled/next-server/app-page-turbo.runtime.dev.js [external] (next/dist/compiled/next-server/app-page-turbo.runtime.dev.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/compiled/next-server/app-page-turbo.runtime.dev.js", () => require("next/dist/compiled/next-server/app-page-turbo.runtime.dev.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/action-async-storage.external.js [external] (next/dist/server/app-render/action-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/action-async-storage.external.js", () => require("next/dist/server/app-render/action-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/after-task-async-storage.external.js [external] (next/dist/server/app-render/after-task-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/after-task-async-storage.external.js", () => require("next/dist/server/app-render/after-task-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/dynamic-access-async-storage.external.js [external] (next/dist/server/app-render/dynamic-access-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/dynamic-access-async-storage.external.js", () => require("next/dist/server/app-render/dynamic-access-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-async-storage.external.js [external] (next/dist/server/app-render/work-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/work-async-storage.external.js", () => require("next/dist/server/app-render/work-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-unit-async-storage.external.js [external] (next/dist/server/app-render/work-unit-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/work-unit-async-storage.external.js", () => require("next/dist/server/app-render/work-unit-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/runtime-reacts.external.js [external] (next/dist/server/runtime-reacts.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/runtime-reacts.external.js", () => require("next/dist/server/runtime-reacts.external.js"));

module.exports = mod;
}),
"[project]/src/app/(app)/FormValidation.tsx [app-ssr] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "FormValidation",
    ()=>FormValidation
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$ssr$2f$react$2e$js__$5b$app$2d$ssr$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/server/route-modules/app-page/vendored/ssr/react.js [app-ssr] (ecmascript)");
"use client";
;
function FormValidation() {
    (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$ssr$2f$react$2e$js__$5b$app$2d$ssr$5d$__$28$ecmascript$29$__["useEffect"])(()=>{
        // List the field's error message (the id in data-error) in aria-describedby
        // only while it's shown: text referenced by aria-describedby is announced
        // even when hidden.
        const linkError = (el, shown)=>{
            const errorId = el.dataset.error;
            if (!errorId) return;
            const ids = (el.getAttribute("aria-describedby") || "").split(/\s+/).filter((id)=>id && id !== errorId);
            if (shown) ids.push(errorId);
            if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
            else el.removeAttribute("aria-describedby");
        };
        // One polite live region for the page.
        const announcer = document.createElement("div");
        announcer.setAttribute("aria-live", "polite");
        announcer.classList.add("visually-hidden");
        document.body.append(announcer);
        let announceTimer;
        let announcedField = null;
        const spokenText = (node)=>{
            const copy = node.cloneNode(true);
            copy.querySelectorAll('[aria-hidden="true"]').forEach((n)=>n.remove());
            copy.querySelectorAll('[role="img"][aria-label]').forEach((n)=>n.replaceWith(`${n.getAttribute("aria-label")}: `));
            return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
        };
        const announceError = (el)=>{
            const error = el.dataset.error ? document.getElementById(el.dataset.error) : null;
            if (!error) return;
            const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : "";
            clearTimeout(announceTimer);
            announcer.textContent = "";
            announcedField = el;
            // Wait until the screen reader has announced the field that receives focus next.
            announceTimer = setTimeout(()=>{
                announcer.textContent = label + spokenText(error);
            }, 500);
        };
        const flagged = new WeakSet();
        const announced = new WeakSet();
        const syncAria = (el, announce = false)=>{
            if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;
            const invalid = el.matches(":user-invalid");
            if (invalid) {
                if (announce && !announced.has(el)) {
                    announceError(el);
                    announced.add(el);
                }
                el.setAttribute("aria-invalid", "true");
                linkError(el, true);
                flagged.add(el);
            } else if (flagged.has(el) || el.hasAttribute("aria-invalid") && el.getAttribute("aria-invalid") !== "true") {
                el.setAttribute("aria-invalid", "false");
                linkError(el, false);
                flagged.delete(el);
                announced.delete(el);
                if (announcedField === el) {
                    clearTimeout(announceTimer);
                    announcer.textContent = "";
                }
            }
        };
        const syncAll = (root = document)=>root.querySelectorAll("input, select, textarea").forEach((el)=>syncAria(el));
        syncAll();
        const onBlur = (e)=>syncAria(e.target, true);
        const onInput = (e)=>{
            const target = e.target;
            if (target.hasAttribute?.("aria-invalid")) syncAria(target);
        };
        const onChange = (e)=>syncAria(e.target, true);
        const onInvalid = (e)=>{
            announced.add(e.target);
            syncAria(e.target);
        };
        const onReset = (e)=>{
            const form = e.target;
            setTimeout(()=>[
                    ...form.elements
                ].forEach((el)=>syncAria(el)), 0);
        };
        document.addEventListener("blur", onBlur, true);
        document.addEventListener("input", onInput, true);
        document.addEventListener("change", onChange, true);
        document.addEventListener("invalid", onInvalid, true);
        document.addEventListener("reset", onReset, true);
        // Newly rendered fields (for example after a client-side navigation or a
        // dialog opens) are checked, but fields without an authored aria-invalid
        // attribute are left alone so server HTML and client hydration agree.
        const observer = new MutationObserver((mutations)=>{
            for (const m of mutations){
                m.addedNodes.forEach((node)=>{
                    if (node instanceof Element) {
                        if (node.matches("input, select, textarea")) syncAria(node);
                        syncAll(node);
                    }
                });
            }
        });
        observer.observe(document.body, {
            childList: true,
            subtree: true
        });
        return ()=>{
            document.removeEventListener("blur", onBlur, true);
            document.removeEventListener("input", onInput, true);
            document.removeEventListener("change", onChange, true);
            document.removeEventListener("invalid", onInvalid, true);
            document.removeEventListener("reset", onReset, true);
            observer.disconnect();
            clearTimeout(announceTimer);
            announcer.remove();
        };
    }, []);
    return null;
}
}),
];

//# sourceMappingURL=%5Broot-of-the-server%5D__0-z0wazqnr2gb._.js.map