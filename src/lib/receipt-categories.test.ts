import { describe, expect, it } from "vitest";
import { suggestCategories, suggestFromKeywords } from "./receipt-categories";

const cats = ["Groceries", "Dining out", "Petrol & toll", "Home", "Health", "Personal care", "Family & kids", "Other"].map(
  (name, i) => ({ id: `c${i}`, name }),
);
const id = (name: string) => cats.find((c) => c.name === name)!.id;

describe("category suggestions", () => {
  it("knows common Malaysian items", () => {
    expect(suggestFromKeywords("Beras wangi 10kg")).toBe("Groceries");
    expect(suggestFromKeywords("Minyak masak 2kg")).toBe("Groceries");
    expect(suggestFromKeywords("Sabun basuh 3kg")).toBe("Home");
    expect(suggestFromKeywords("Panadol actifast 20s")).toBe("Health");
    expect(suggestFromKeywords("RON95")).toBe("Petrol & toll");
    expect(suggestFromKeywords("Shampoo sunsilk 400ml")).toBe("Personal care");
    expect(suggestFromKeywords("Pampers L 40s")).toBe("Family & kids");
    expect(suggestFromKeywords("Teh tarik")).toBe("Dining out");
    expect(suggestFromKeywords("Mystery thing")).toBe(null);
  });

  it("prefers history, then keywords, then the shop", () => {
    const history = new Map([
      ["roti gardenia", id("Family & kids")],
      ["shop:kedai a", id("Other")],
    ]);
    expect(
      suggestCategories([{ name: "Roti gardenia" }, { name: "Telur gred A" }, { name: "Mystery" }], "Kedai A", cats, history),
    ).toEqual([id("Family & kids"), id("Groceries"), id("Other")]);
  });

  it("treats everything at a restaurant as dining out", () => {
    expect(suggestCategories([{ name: "Teh o" }, { name: "Telur mata" }], "Restoran Selera Kampung", cats, new Map())).toEqual([
      id("Dining out"),
      id("Dining out"),
    ]);
  });

  it("ignores renamed or missing categories", () => {
    expect(suggestCategories([{ name: "Beras" }], null, [{ id: "x", name: "Food" }], new Map())).toEqual([null]);
  });
});
