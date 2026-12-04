(globalThis["TURBOPACK"] || (globalThis["TURBOPACK"] = [])).push([typeof document === "object" ? document.currentScript : undefined,
"[project]/src/app/(app)/FormValidation.tsx [app-client] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "FormValidation",
    ()=>FormValidation
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/compiled/react/index.js [app-client] (ecmascript)");
var _s = __turbopack_context__.k.signature();
"use client";
;
function FormValidation() {
    _s();
    (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useEffect"])({
        "FormValidation.useEffect": ()=>{
            // List the field's error message (the id in data-error) in aria-describedby
            // only while it's shown: text referenced by aria-describedby is announced
            // even when hidden.
            const linkError = {
                "FormValidation.useEffect.linkError": (el, shown)=>{
                    const errorId = el.dataset.error;
                    if (!errorId) return;
                    const ids = (el.getAttribute("aria-describedby") || "").split(/\s+/).filter({
                        "FormValidation.useEffect.linkError.ids": (id)=>id && id !== errorId
                    }["FormValidation.useEffect.linkError.ids"]);
                    if (shown) ids.push(errorId);
                    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
                    else el.removeAttribute("aria-describedby");
                }
            }["FormValidation.useEffect.linkError"];
            // One polite live region for the page.
            const announcer = document.createElement("div");
            announcer.setAttribute("aria-live", "polite");
            announcer.classList.add("visually-hidden");
            document.body.append(announcer);
            let announceTimer;
            let announcedField = null;
            const spokenText = {
                "FormValidation.useEffect.spokenText": (node)=>{
                    const copy = node.cloneNode(true);
                    copy.querySelectorAll('[aria-hidden="true"]').forEach({
                        "FormValidation.useEffect.spokenText": (n)=>n.remove()
                    }["FormValidation.useEffect.spokenText"]);
                    copy.querySelectorAll('[role="img"][aria-label]').forEach({
                        "FormValidation.useEffect.spokenText": (n)=>n.replaceWith(`${n.getAttribute("aria-label")}: `)
                    }["FormValidation.useEffect.spokenText"]);
                    return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
                }
            }["FormValidation.useEffect.spokenText"];
            const announceError = {
                "FormValidation.useEffect.announceError": (el)=>{
                    const error = el.dataset.error ? document.getElementById(el.dataset.error) : null;
                    if (!error) return;
                    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : "";
                    clearTimeout(announceTimer);
                    announcer.textContent = "";
                    announcedField = el;
                    // Wait until the screen reader has announced the field that receives focus next.
                    announceTimer = setTimeout({
                        "FormValidation.useEffect.announceError": ()=>{
                            announcer.textContent = label + spokenText(error);
                        }
                    }["FormValidation.useEffect.announceError"], 500);
                }
            }["FormValidation.useEffect.announceError"];
            const flagged = new WeakSet();
            const announced = new WeakSet();
            const syncAria = {
                "FormValidation.useEffect.syncAria": (el, announce = false)=>{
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
                }
            }["FormValidation.useEffect.syncAria"];
            const syncAll = {
                "FormValidation.useEffect.syncAll": (root = document)=>root.querySelectorAll("input, select, textarea").forEach({
                        "FormValidation.useEffect.syncAll": (el)=>syncAria(el)
                    }["FormValidation.useEffect.syncAll"])
            }["FormValidation.useEffect.syncAll"];
            syncAll();
            const onBlur = {
                "FormValidation.useEffect.onBlur": (e)=>syncAria(e.target, true)
            }["FormValidation.useEffect.onBlur"];
            const onInput = {
                "FormValidation.useEffect.onInput": (e)=>{
                    const target = e.target;
                    if (target.hasAttribute?.("aria-invalid")) syncAria(target);
                }
            }["FormValidation.useEffect.onInput"];
            const onChange = {
                "FormValidation.useEffect.onChange": (e)=>syncAria(e.target, true)
            }["FormValidation.useEffect.onChange"];
            const onInvalid = {
                "FormValidation.useEffect.onInvalid": (e)=>{
                    announced.add(e.target);
                    syncAria(e.target);
                }
            }["FormValidation.useEffect.onInvalid"];
            const onReset = {
                "FormValidation.useEffect.onReset": (e)=>{
                    const form = e.target;
                    setTimeout({
                        "FormValidation.useEffect.onReset": ()=>[
                                ...form.elements
                            ].forEach({
                                "FormValidation.useEffect.onReset": (el)=>syncAria(el)
                            }["FormValidation.useEffect.onReset"])
                    }["FormValidation.useEffect.onReset"], 0);
                }
            }["FormValidation.useEffect.onReset"];
            document.addEventListener("blur", onBlur, true);
            document.addEventListener("input", onInput, true);
            document.addEventListener("change", onChange, true);
            document.addEventListener("invalid", onInvalid, true);
            document.addEventListener("reset", onReset, true);
            // Newly rendered fields (for example after a client-side navigation or a
            // dialog opens) are checked, but fields without an authored aria-invalid
            // attribute are left alone so server HTML and client hydration agree.
            const observer = new MutationObserver({
                "FormValidation.useEffect": (mutations)=>{
                    for (const m of mutations){
                        m.addedNodes.forEach({
                            "FormValidation.useEffect": (node)=>{
                                if (node instanceof Element) {
                                    if (node.matches("input, select, textarea")) syncAria(node);
                                    syncAll(node);
                                }
                            }
                        }["FormValidation.useEffect"]);
                    }
                }
            }["FormValidation.useEffect"]);
            observer.observe(document.body, {
                childList: true,
                subtree: true
            });
            return ({
                "FormValidation.useEffect": ()=>{
                    document.removeEventListener("blur", onBlur, true);
                    document.removeEventListener("input", onInput, true);
                    document.removeEventListener("change", onChange, true);
                    document.removeEventListener("invalid", onInvalid, true);
                    document.removeEventListener("reset", onReset, true);
                    observer.disconnect();
                    clearTimeout(announceTimer);
                    announcer.remove();
                }
            })["FormValidation.useEffect"];
        }
    }["FormValidation.useEffect"], []);
    return null;
}
_s(FormValidation, "OD7bBpZva5O2jO+Puf00hKivP7c=");
_c = FormValidation;
var _c;
__turbopack_context__.k.register(_c, "FormValidation");
if (typeof globalThis.$RefreshHelpers$ === 'object' && globalThis.$RefreshHelpers !== null) {
    __turbopack_context__.k.registerExports(__turbopack_context__.m, globalThis.$RefreshHelpers$);
}
}),
]);

//# sourceMappingURL=src_app_%28app%29_FormValidation_tsx_1u9k4xgypksm_._.js.map