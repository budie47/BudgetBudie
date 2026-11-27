// Suggests a category for each receipt item, in this order:
//   1. what you chose last time for the same item name
//   2. Malaysian keyword rules (English and Bahasa Melayu)
//   3. what you chose last time for the same shop
//   4. the shop type (a restaurant means Dining out, a petrol station Petrol & toll)
//
// Rules refer to the starter category names; if you renamed a category, the
// rule simply stops matching and history takes over.

type Rule = { category: string; words: RegExp };

const ITEM_RULES: Rule[] = [
  { category: "Petrol & toll", words: /\b(ron\s?9[57]|ron\s?100|diesel|petrol|v-?power|primax|blaze|toll|tol|smart\s?tag)\b/i },
  {
    category: "Health",
    words:
      /\b(panadol|paracetamol|ubat|vitamin|clinic|klinik|pharmacy|farmasi|plaster|antiseptic|dettol\s?liquid|medicine|syrup|ubat\s?batuk|strepsils|gaviscon|mask|pelitup)\b/i,
  },
  {
    category: "Personal care",
    words:
      /\b(shampoo|syampu|conditioner|toothpaste|ubat\s?gigi|berus\s?gigi|toothbrush|lotion|deodorant|razor|pencuci\s?muka|facial|sunscreen|body\s?wash|sabun\s?mandi|cotton|pad|tuala\s?wanita)\b/i,
  },
  {
    category: "Family & kids",
    words: /\b(diaper|lampin|pampers|mamypoko|drypers|susu\s?formula|formula\s?milk|baby|bayi|wipes|tisu\s?basah)\b/i,
  },
  {
    category: "Home",
    words:
      /\b(sabun\s?basuh|detergent|softener|pelembut|tisu|tissue|toilet\s?roll|dish|pencuci|bleach|clorox|lantai|floor|sponge|span|trash\s?bag|beg\s?sampah|bateri|battery|mentol|bulb|ubat\s?nyamuk|ridsect|baygon|dynamo|breeze|top\s?detergent)\b/i,
  },
  {
    category: "Dining out",
    words:
      /\b(nasi\s?lemak|nasi\s?goreng|nasi\s?kandar|nasi\s?ayam|mee\s?goreng|mi\s?goreng|kuey\s?teow|char\s?kuey|roti\s?canai|roti\s?telur|roti\s?bakar|tosai|thosai|teh\s?tarik|teh\s?o|teh\s?ais|kopi\s?o|kopi\s?ais|milo\s?ais|milo\s?dinosaur|limau\s?ais|sirap|bandung|burger|set\s?meal|combo|latte|cappuccino|americano|mocha|frappe|ais\s?kacang|cendol|satay|sate|tomyam|tom\s?yam|laksa|chicken\s?rice|fried\s?rice|meal)\b/i,
  },
  {
    category: "Groceries",
    words:
      /\b(beras|rice|minyak\s?masak|cooking\s?oil|minyak|telur|egg|eggs|gula|sugar|garam|salt|tepung|flour|roti|bread|susu|milk|ayam|chicken|daging|beef|ikan|fish|udang|prawn|sayur|vegetable|bawang|onion|garlic|halia|ginger|cili|chilli|kicap|soy\s?sauce|sos|sauce|santan|mee|noodle|maggi|biskut|biscuit|milo|nescafe|kopi|coffee|teh|tea|buah|fruit|pisang|banana|epal|apple|oren|orange|tembikai|keju|cheese|mentega|butter|planta|yogurt|cereal|oat|jem|jam|air\s?mineral|mineral\s?water|water|tauhu|tofu|tempe|kentang|potato|tomato|lobak|carrot|kangkung|sawi|bayam)\b/i,
  },
];

const SHOP_RULES: Rule[] = [
  { category: "Petrol & toll", words: /\b(petronas|shell|petron|caltex|bhpetrol|bhp|five\s?petroleum|plus\s?malaysia|touch\s?'?n\s?go\s?reload)\b/i },
  { category: "Health", words: /\b(pharmacy|farmasi|guardian|watsons|caring|big\s?pharmacy|klinik|clinic|hospital)\b/i },
  {
    category: "Dining out",
    words:
      /\b(restoran|restaurant|cafe|café|kafe|kopitiam|mamak|nasi\s?kandar|warung|gerai|bistro|bakery|kfc|mcdonald'?s|mcd|marrybrown|texas\s?chicken|pizza|domino|starbucks|zus|tealive|chagee|secret\s?recipe|subway|oldtown|food\s?court|medan\s?selera)\b/i,
  },
  {
    category: "Groceries",
    words:
      /\b(kedai\s?runcit|runcit|mart|minimart|supermarket|hypermarket|pasar\s?raya|pasaraya|lotus'?s|tesco|aeon|giant|mydin|econsave|jaya\s?grocer|village\s?grocer|99\s?speedmart|speedmart|family\s?mart|7-?eleven|kk\s?mart|nsk|grocer)\b/i,
  },
];

export function suggestFromKeywords(itemName: string): string | null {
  for (const rule of ITEM_RULES) if (rule.words.test(itemName)) return rule.category;
  return null;
}

export function suggestFromShop(merchant: string | null): string | null {
  if (!merchant) return null;
  for (const rule of SHOP_RULES) if (rule.words.test(merchant)) return rule.category;
  return null;
}

export type CategoryRef = { id: string; name: string };

/**
 * Picks a category id for each item. `history` maps lowercased item names and
 * merchant names (prefixed "shop:") to the category id last used.
 */
export function suggestCategories(
  items: { name: string }[],
  merchant: string | null,
  categories: CategoryRef[],
  history: Map<string, string>,
): (string | null)[] {
  const byName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
  const ids = new Set(categories.map((c) => c.id));
  const known = (id: string | undefined) => (id && ids.has(id) ? id : null);
  const named = (name: string | null) => (name ? (byName.get(name.toLowerCase()) ?? null) : null);

  const shopHistory = merchant ? known(history.get(`shop:${merchant.toLowerCase()}`)) : null;
  // The shop type wins over item keywords when it's a restaurant, so "teh" at
  // a kopitiam is Dining out rather than Groceries.
  const shopType = named(suggestFromShop(merchant));
  const shopIsRestaurant = suggestFromShop(merchant) === "Dining out";

  return items.map((item) => {
    const fromHistory = known(history.get(item.name.toLowerCase()));
    if (fromHistory) return fromHistory;
    if (shopIsRestaurant && shopType) return shopType;
    return named(suggestFromKeywords(item.name)) ?? shopHistory ?? shopType;
  });
}
