import { describe, expect, it } from "vitest";

import { fillTemplate, whatsappLink, whatsappNumber } from "./followUpMessage.js";

const row = {
  member_name: "Paul Mbarga", service_name: "Musculation", plan_name: "Mensuel", end_date: "2026-12-12",
};

describe("follow-up message", () => {
  it("fills the placeholders, first name first", () => {
    const text = fillTemplate("Bonjour {prenom} ({nom}), {service} {formule} finit le {date} à {salle}.", row, "Borne 15");
    expect(text).toMatch(/^Bonjour Paul \(Paul Mbarga\), Musculation Mensuel finit le 12 /);
    expect(text).toMatch(/à Borne 15\.$/);
  });

  it("leaves an unknown placeholder visible", () => {
    expect(fillTemplate("Salut {prénom}", row)).toBe("Salut {prénom}");
  });

  it("makes a wa.me link with Cameroon's code", () => {
    expect(whatsappNumber("+237 690 00 00 01")).toBe("237690000001");
    expect(whatsappNumber("690000001")).toBe("237690000001");
    expect(whatsappLink("+237690000001", "Bonjour & à bientôt")).toBe(
      "https://wa.me/237690000001?text=Bonjour%20%26%20%C3%A0%20bient%C3%B4t"
    );
  });
});
