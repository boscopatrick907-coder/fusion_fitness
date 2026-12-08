import { getIntlLocale } from "../i18n/index.js";

/**
 * Build the WhatsApp follow-up message and link.
 * Placeholders in a template: {prenom} {nom} {service} {formule} {date} {salle}
 * (English names work too: {first_name} {name} {plan} {gym}).
 */

/** "12 décembre" / "12 December": friendlier than a short date in a message. */
export function messageDate(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = String(isoDate).slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat(getIntlLocale(), { day: "numeric", month: "long", timeZone: "UTC" })
    .format(date)
    .replace(/[  ]/g, " ");
}

export function fillTemplate(template, row, gymName = "") {
  const name = (row.member_name || "").trim();
  const values = {
    prenom: name.split(/\s+/)[0] || name,
    nom: name,
    service: row.service_name || "",
    formule: row.plan_name || "",
    date: messageDate(row.end_date),
    salle: gymName,
  };
  Object.assign(values, {
    first_name: values.prenom, name: values.nom, plan: values.formule, gym: values.salle,
  });
  // Unknown placeholders are left as typed, so a typo is visible in the preview.
  return String(template || "").replace(/\{(\w+)\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
  );
}

/** Digits only, with Cameroon's 237 in front when the number has none. */
export function whatsappNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 9) return `237${digits}`;
  return digits;
}

export function whatsappLink(phone, text) {
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`;
}
