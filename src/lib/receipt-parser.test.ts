import { describe, expect, it } from "vitest";
import { checkTotals, findDate, parseReceipt, tidyName } from "./receipt-parser";

const lines = (text: string) => text.trim().split("\n").map((t) => ({ text: t.trim(), score: 0.99 }));

describe("parseReceipt", () => {
  it("reads a Bahasa Melayu grocery receipt with a quantity line and rounding", () => {
    const r = parseReceipt(
      lines(`
        KEDAI RUNCIT SERI MURNI
        No. 12, Jalan Melati 3
        43000 Kajang, Selangor
        26/11/2026 18:42 Resit: 004817
        BERAS WANGI 10KG  32.90
        MINYAK MASAK 2KG  11.90
        TELUR GRED A 30B  13.50
        GULA 1KG  2.85
        2 x 1.95
        ROTI GARDENIA  3.90
        SABUN BASUH 3KG  18.90
        JUMLAH KECIL  83.95
        SST 0%  0.00
        PEMBUNDARAN  -0.00
        JUMLAH  83.95
        TUNAI  100.00
        BAKI  16.05
        TERIMA KASIH`),
    );
    expect(r.merchant).toBe("KEDAI RUNCIT SERI MURNI");
    expect(r.date).toBe("2026-11-26");
    expect(r.currency).toBe("MYR");
    expect(r.items.map((i) => [i.name, i.amount, i.qty])).toEqual([
      ["Beras wangi 10kg", "32.90", null],
      ["Minyak masak 2kg", "11.90", null],
      ["Telur gred a 30b", "13.50", null],
      ["Gula 1kg", "2.85", null],
      ["Roti gardenia", "3.90", 2],
      ["Sabun basuh 3kg", "18.90", null],
    ]);
    expect(r.subtotal).toBe("83.95");
    expect(r.total).toBe("83.95");
    expect(r.payment).toBe("cash");
    expect(checkTotals(r).matches).toBe(true);
  });

  it("reads a restaurant bill with service charge, SST and rounding", () => {
    const r = parseReceipt(
      lines(`
        RESTORAN SELERA KAMPUNG
        Lot 5, Jalan Pasar, 50050 Kuala Lumpur
        Table: 12  Pax: 3
        Date: 25-11-2026 13:05
        NASI LEMAK AYAM  12.50
        MEE GORENG MAMAK  9.00
        TEH TARIK  2.50
        2 @ 3.50  7.00
        SUB TOTAL  31.00
        SERVICE CHARGE 10%  3.10
        SST 6%  2.05
        ROUNDING ADJ  -0.05
        TOTAL  36.10
        VISA  36.10`),
    );
    expect(r.merchant).toBe("RESTORAN SELERA KAMPUNG");
    expect(r.date).toBe("2026-11-25");
    expect(r.items.map((i) => i.amount)).toEqual(["12.50", "9.00", "2.50"]);
    expect(r.serviceCharge).toBe("3.10");
    expect(r.tax).toBe("2.05");
    expect(r.rounding).toBe("-0.05");
    expect(r.total).toBe("36.10");
    expect(r.payment).toBe("card");
    // The quantity line has no name of its own, so it isn't an item: the check flags it.
    const check = checkTotals(r);
    expect(check.matches).toBe(false);
    expect(check.difference).toBe("7.00");
  });

  it("handles item codes, tax codes, a discount and tax-inclusive totals", () => {
    const r = parseReceipt(
      lines(`
        MEGA HYPERMARKET (123456-X)
        Tel: 03-1234 5678
        27.11.2026
        9556001234567 MILO 1KG  21.90 SR
        9556007654321 SUSU SEGAR 1L  7.80 ZR
        CEREAL CORN FLAKES  12.10 SR
        MEMBER SAVINGS  -2.00
        TOTAL INCL SST  39.80
        TNG EWALLET  39.80`),
    );
    expect(r.merchant).toBe("MEGA HYPERMARKET");
    expect(r.date).toBe("2026-11-27");
    expect(r.items.map((i) => [i.name, i.amount])).toEqual([
      ["Milo 1kg", "21.90"],
      ["Susu segar 1l", "7.80"],
      ["Cereal corn flakes", "12.10"],
    ]);
    expect(r.discount).toBe("2.00");
    expect(r.taxIncluded).toBe(true);
    expect(r.total).toBe("39.80");
    expect(r.payment).toBe("ewallet");
    expect(checkTotals(r).matches).toBe(true);
  });

  it("joins a name with a price printed on the next line", () => {
    const r = parseReceipt(
      lines(`
        KOPITIAM MAJU
        NASI LEMAK SPECIAL
        8.50
        KOPI O AIS  2.80
        TOTAL  11.30`),
    );
    expect(r.items.map((i) => [i.name, i.amount])).toEqual([
      ["Nasi lemak special", "8.50"],
      ["Kopi o ais", "2.80"],
    ]);
    expect(checkTotals(r).matches).toBe(true);
  });

  it("reads a petrol receipt and detects foreign currency", () => {
    const p = parseReceipt(lines(`PETRONAS JALAN DUTA\nRON95  50.00\nTOTAL RM  50.00\nCASH  50.00`));
    expect(p.items.map((i) => [i.name, i.amount])).toEqual([["Ron95", "50.00"]]);
    expect(p.total).toBe("50.00");

    const t = parseReceipt(lines(`7-ELEVEN SUKHUMVIT\nWATER 600ML  ฿ 15.00\nTOTAL  ฿ 15.00`), "MYR");
    expect(t.currency).toBe("THB");
  });

  it("marks low-confidence lines as uncertain", () => {
    const r = parseReceipt([
      { text: "KEDAI A", score: 0.99 },
      { text: "ROTI GRDN  3.82", score: 0.62 },
      { text: "TOTAL  3.82", score: 0.99 },
    ]);
    expect(r.items[0].uncertain).toBe(true);
  });
});

describe("helpers", () => {
  it("parses day-first dates in several formats", () => {
    expect(findDate("26/11/2026")).toBe("2026-11-26");
    expect(findDate("26-11-26 18:42")).toBe("2026-11-26");
    expect(findDate("2026-11-26")).toBe("2026-11-26");
    expect(findDate("26 Nov 2026")).toBe("2026-11-26");
    expect(findDate("26 Dis 2026")).toBe("2026-12-26");
    expect(findDate("31/02/2026")).toBe(null);
  });

  it("tidies names", () => {
    expect(tidyName("BERAS WANGI 10KG")).toBe("Beras wangi 10kg");
    expect(tidyName("Milo Tin")).toBe("Milo Tin");
  });

  it("checks totals with rounding and discount", () => {
    expect(
      checkTotals({
        items: [{ amount: "83.87" }],
        tax: null,
        taxIncluded: false,
        serviceCharge: null,
        discount: null,
        rounding: "-0.02",
        total: "83.85",
      }).matches,
    ).toBe(true);
  });
});
