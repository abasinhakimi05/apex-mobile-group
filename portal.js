// Shared code for the buyer account pages (register, login, account, admin).
import { firebaseConfig, ADMIN_EMAILS, WEB3FORMS_KEY } from "./firebase-config.js?v=2";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
export const app = configured ? initializeApp(firebaseConfig) : null;
export const auth = configured ? getAuth(app) : null;
export const db = configured ? getFirestore(app) : null;

export const BUSINESS_TYPES = [
  "Repair shop", "Refurbisher", "Reseller / retail store",
  "Wholesaler / distributor", "Exporter", "Other"
];
export const VOLUMES = ["20–49 units / month", "50–99 units / month", "100–499 units / month", "500+ units / month"];
export const GRADES = ["A/A-", "AB", "CD"];
export const LICENSE_TYPES = ["Business license", "Tax ID / EIN", "Resale certificate", "VAT number", "Other"];
export const STATUSES = ["New", "Quoted", "Won", "Lost"];

export const $ = (sel, root = document) => root.querySelector(sel);

export function isAdminUser(user) {
  return Boolean(user && user.emailVerified && ADMIN_EMAILS.includes((user.email || "").toLowerCase()));
}

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function fmtDate(ts) {
  if (!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function fillOptions(select, values, placeholder) {
  select.innerHTML = (placeholder ? `<option value="">${esc(placeholder)}</option>` : "") +
    values.map(v => `<option>${esc(v)}</option>`).join("");
}

export function fillChecks(container, name, values) {
  container.innerHTML = values.map(v =>
    `<label><input type="checkbox" name="${esc(name)}" value="${esc(v)}"> ${esc(v)}</label>`).join("");
}

export function checkedValues(form, name) {
  return [...form.querySelectorAll(`input[name="${name}"]:checked`)].map(i => i.value);
}

export function setChecked(form, name, values = []) {
  form.querySelectorAll(`input[name="${name}"]`).forEach(i => { i.checked = values.includes(i.value); });
}

export function showMsg(el, text, kind = "") {
  el.textContent = text;
  el.className = "msg" + (kind ? " " + kind : "");
}

// Turns Firebase error codes into plain sentences.
export function friendlyError(err) {
  const code = err && err.code ? err.code : "";
  const map = {
    "auth/email-already-in-use": "An account with this email already exists. Try signing in instead.",
    "auth/invalid-email": "That email address doesn't look right.",
    "auth/weak-password": "Please use a password with at least 8 characters.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/wrong-password": "Email or password is incorrect.",
    "auth/user-not-found": "Email or password is incorrect.",
    "auth/too-many-requests": "Too many attempts. Please wait a few minutes and try again.",
    "auth/network-request-failed": "Network error. Check your connection and try again.",
    "permission-denied": "You don't have access to this."
  };
  return map[code] || "Something went wrong. Please try again or email sales@apexmobilegroup.com.";
}

// Sends a copy to the sales@ inbox through Web3Forms. Never throws.
// keepalive lets the request finish even if the page navigates away.
export function notifySales(subject, fields) {
  try {
    const body = new FormData();
    body.append("access_key", WEB3FORMS_KEY);
    body.append("subject", subject);
    body.append("from_name", "Apex Mobile Group Website");
    Object.entries(fields).forEach(([k, v]) => body.append(k, Array.isArray(v) ? v.join(", ") : (v ?? "")));
    return fetch("https://api.web3forms.com/submit", { method: "POST", body, keepalive: true })
      .then(r => r.json()).catch(err => ({ success: false, error: String(err) }));
  } catch (err) { return Promise.resolve({ success: false, error: String(err) }); }
}

// Firebase notices a confirmed email by itself, but the sign-in token the database checks
// can stay "not confirmed" for up to an hour. Compare the token itself and renew it if it's behind.
export async function freshUser(user) {
  try {
    if (!user.emailVerified) await user.reload();
    if (user.emailVerified && !(await user.getIdTokenResult()).claims.email_verified) await user.getIdToken(true);
  } catch (err) { console.error("refresh sign-in", err); }
  return auth.currentUser;
}

// Longest text the database accepts per field. Keep in sync with firestore.rules.
const PROFILE_LIMITS = { businessName: 200, contactName: 200, phone: 60, country: 100, city: 100, website: 300,
  models: 500, targetPrice: 100, notes: 2000, licenseNumber: 100 };
const QUOTE_LIMITS = { model: 120, storage: 60, targetPrice: 60, notes: 2000 };
const LABELS = { businessName: "business name", contactName: "name", phone: "phone number", country: "country",
  city: "city", website: "website", model: "model", models: "models", storage: "storage",
  targetPrice: "target price", notes: "notes", licenseNumber: "document number" };

// Returns a plain message if something is too long to save, or "".
export function tooLong(fields, kind = "profile") {
  const limits = kind === "quote" ? QUOTE_LIMITS : PROFILE_LIMITS;
  const k = Object.keys(limits).find(k => String(fields[k] || "").trim().length > limits[k]);
  return k ? `Please shorten the ${LABELS[k]} to ${limits[k]} characters.${k === "targetPrice" ? " You can put more detail in the notes." : ""}` : "";
}

// Sign-up details kept in the buyer's own browser until the database has them, so nothing
// has to be typed twice if saving fails. Never holds the password.
const PENDING = "apexPendingProfile";
export function keepPending(profile) {
  try {
    if (profile) localStorage.setItem(PENDING, JSON.stringify({ ...profile, createdAt: undefined, updatedAt: undefined }));
    else localStorage.removeItem(PENDING);
  } catch (_) { /* storage blocked: carry on without it */ }
}
export function readPending(email) {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING) || "null");
    return p && p.email === (email || "").toLowerCase() ? p : null;
  } catch (_) { return null; }
}

// Stock email choice, one record per buyer. "verified" mirrors the confirmed-email
// status, so staff only ever email confirmed addresses.
export function saveAlert(user, on) {
  return setDoc(doc(db, "stockAlerts", user.uid),
    { email: user.email, on, verified: Boolean(user.emailVerified), updatedAt: serverTimestamp() });
}

// Returns true, false, or null if the buyer has never chosen.
export async function loadAlert(user) {
  const snap = await getDoc(doc(db, "stockAlerts", user.uid));
  if (!snap.exists()) return null;
  const d = snap.data();
  if (d.on && !d.verified && user.emailVerified) await saveAlert(user, true);
  return d.on;
}

// Waits for background work, but never longer than ms.
export function settle(promises, ms = 6000) {
  return Promise.race([Promise.allSettled(promises), new Promise(r => setTimeout(r, ms))]);
}

// Fills the header with "Sign in / Create account" or "account / sign out".
export function initHeader() {
  const right = $("#navRight");
  if (!right) return;
  if (!configured) { right.innerHTML = `<a href="index.html">Back to site</a>`; return; }
  onAuthStateChanged(auth, user => {
    if (user) {
      right.innerHTML =
        `<span class="who">${esc(user.email)}</span>` +
        (isAdminUser(user) ? `<a href="admin.html">Admin</a>` : "") +
        `<a href="stock.html">Live stock</a>` +
        `<a href="account.html">My account</a>` +
        `<a href="#" id="signOutLink">Sign out</a>`;
      $("#signOutLink").addEventListener("click", async e => {
        e.preventDefault();
        await signOut(auth);
        location.href = "login.html";
      });
    } else {
      right.innerHTML = `<a href="login.html">Sign in</a><a class="btn btn-black btn-small" href="register.html">Create account</a>`;
    }
  });
}

export function notConfiguredNotice(target) {
  target.innerHTML = `<div class="notice warn">Buyer accounts are being set up and will be available shortly.
    In the meantime, request pricing on the <a href="index.html#quote">main page</a> or email
    <a href="mailto:sales@apexmobilegroup.com">sales@apexmobilegroup.com</a>.</div>`;
}
