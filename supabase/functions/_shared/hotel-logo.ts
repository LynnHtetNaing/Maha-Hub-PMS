// The hotel's own logo in guest-facing mail (booking confirmation, tax invoice / document link, Booking Engine mails).
// The logo is the one the provider added for the hotel in the console (the same picture the PMS uses in its menu bar, registration card and
// invoice). It is kept inside the hotel's cloud data as an embedded image, which mail apps block, so it is copied once into the public
// "hotel-logos" folder and the mail points to that web address. A new logo gets a new address (the name is the picture's own fingerprint).
// No logo set: the header shows the hotel name only. Never log pictures or addresses.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

// deno-lint-ignore no-explicit-any
export async function hotelLogoUrl(admin: any, SB: string, propertyId: string): Promise<string> {
  try {
    /* the hotel's settings are kept record by record: collection "$set", one record per setting, value in data.v (the logo is the record "logo") */
    const { data: row } = await admin.from("maha_records").select("logo:data->>v").eq("property_id", propertyId).eq("collection", "$set").eq("rec_key", "logo").eq("deleted", false).maybeSingle();
    const logo = String((row && row.logo) || "");
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(logo);
    if (!m || logo.length > 700_000) return "";
    const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    const name = propertyId + "/" + hex(await crypto.subtle.digest("SHA-256", bytes)).slice(0, 24) + "." + (m[1] === "jpeg" ? "jpg" : m[1]);
    const up = await admin.storage.from("hotel-logos").upload(name, bytes, { contentType: "image/" + m[1], upsert: false });
    if (up.error && !/exists|duplicate/i.test(String(up.error.message || ""))) return "";
    return SB.replace(/\/+$/, "") + "/storage/v1/object/public/hotel-logos/" + name;
  } catch { return ""; }
}

/* the dark header bar of a guest mail: the hotel's logo on a small white tile (so any logo reads on the dark bar) and the hotel's name.
   Same bar colour, height and type as before; only the Maha Hub gate and name give way to the hotel's. */
export function hotelHeaderCell(hotelName: string, logoUrl: string, bar: string): string {
  const tile = logoUrl
    ? `<td style="padding-right:12px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background:#ffffff;border-radius:10px;padding:4px"><img src="${esc(logoUrl)}" alt="" height="40" style="display:block;border:0;max-width:120px;height:40px;width:auto"></td></tr></table></td>` : "";
  return `<tr><td style="background:${bar};padding:16px 28px"><table role="presentation" cellspacing="0" cellpadding="0"><tr>${tile}<td style="color:#ffffff;font-weight:bold;font-size:18px;letter-spacing:1px">${esc(hotelName || "Your hotel")}</td></tr></table></td></tr>`;
}
