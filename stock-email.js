// Once-a-day "new stock" email, sent through Brevo when staff publish a list.
// The Brevo key lives in Firestore settings/email (staff only). Never put it in this file.
const API = "https://api.brevo.com/v3";
const SITE = "https://apexmobilegroup.com";
export const SUBJECT = "New stock and prices at Apex Mobile Group";
const LIST_NAME = "Apex stock emails";

const escHtml = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Calendar day in Oregon, e.g. "2026-12-30".
export const today = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

// No prices in the email: buyers sign in to see them.
export function buildEmail(lines, address) {
  return `<!DOCTYPE html><html><body style="margin:0;background:#ffffff;font-family:Helvetica,Arial,sans-serif;color:#111111">
<div style="max-width:520px;margin:0 auto;padding:36px 24px">
<p style="font-size:18px;font-weight:bold;margin:0 0 24px">Apex Mobile Group</p>
<p style="font-size:16px;line-height:1.6;margin:0 0 24px">Our live stock list was just updated: ${Number(lines)} lines across A/A−, AB and CD.</p>
<p style="margin:0 0 36px"><a href="${SITE}/stock.html" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;padding:14px 24px;border-radius:8px;font-size:15px">See live stock and pricing</a></p>
<p style="font-size:12px;line-height:1.6;color:#666666;margin:0">You asked for stock emails on apexmobilegroup.com.<br>
Apex Mobile Group, ${escHtml(address)}<br>
<a href="{{ unsubscribe }}" style="color:#666666">Unsubscribe</a></p>
</div></body></html>`;
}

async function call(key, method, path, body) {
  const r = await fetch(API + path, {
    method, headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Brevo said: ${data.message || r.status}.`);
  return data;
}

async function findOrMakeList(key) {
  const { lists = [] } = await call(key, "GET", "/contacts/lists?limit=50");
  const found = lists.find(l => l.name === LIST_NAME);
  if (found) return found.id;
  const { folders = [] } = await call(key, "GET", "/contacts/folders?limit=10&offset=0");
  const folderId = folders.length ? folders[0].id : (await call(key, "POST", "/contacts/folders", { name: "Apex" })).id;
  return (await call(key, "POST", "/contacts/lists", { name: LIST_NAME, folderId })).id;
}

async function listContacts(key, listId) {
  const all = [];
  for (;;) {
    const { contacts = [], count = 0 } = await call(key, "GET", `/contacts/lists/${listId}/contacts?limit=500&offset=${all.length}`);
    all.push(...contacts);
    if (!contacts.length || all.length >= count) return all;
  }
}

// Makes the Brevo list match the buyers who want emails, then sends one campaign.
// Returns { sent, unsubscribed }: how many it went to, and who has unsubscribed inside Brevo.
export async function sendStockEmail({ key, address, lines, emails }) {
  const listId = await findOrMakeList(key);
  for (const email of emails) await call(key, "POST", "/contacts", { email, listIds: [listId], updateEnabled: true });
  const onList = await listContacts(key, listId);
  const want = new Set(emails.map(e => e.toLowerCase()));
  const unsubscribed = onList.filter(c => c.emailBlacklisted).map(c => c.email.toLowerCase());
  const remove = onList.map(c => c.email).filter(e => !want.has(e.toLowerCase()) || unsubscribed.includes(e.toLowerCase()));
  for (let i = 0; i < remove.length; i += 150)
    await call(key, "POST", `/contacts/lists/${listId}/contacts/remove`, { emails: remove.slice(i, i + 150) });
  const sent = [...want].filter(e => !unsubscribed.includes(e)).length;
  if (!sent) return { sent, unsubscribed };
  const { id } = await call(key, "POST", "/emailCampaigns", {
    name: `Stock update ${today()}`, subject: SUBJECT,
    sender: { name: "Apex Mobile Group", email: "sales@apexmobilegroup.com" }, replyTo: "sales@apexmobilegroup.com",
    htmlContent: buildEmail(lines, address), recipients: { listIds: [listId] }
  });
  await call(key, "POST", `/emailCampaigns/${id}/sendNow`);
  return { sent, unsubscribed };
}
