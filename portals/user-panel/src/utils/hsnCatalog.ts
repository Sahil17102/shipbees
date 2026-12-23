export type HsnSuggestion = {
  code: string
  description: string
  keywords: string[]
}

// Product-name matching is intentionally advisory. HSN classification depends on
// material, construction and use, so the seller must select/confirm the final code.
const HSN_CATALOG: HsnSuggestion[] = [
  { code: '0901', description: 'Coffee', keywords: ['coffee', 'coffee beans'] },
  { code: '0902', description: 'Tea', keywords: ['tea', 'green tea', 'black tea'] },
  { code: '1905', description: 'Bread, biscuits and bakery products', keywords: ['bread', 'biscuit', 'cookie', 'cake', 'bakery'] },
  { code: '2106', description: 'Other food preparations', keywords: ['food supplement', 'protein powder', 'food mix'] },
  { code: '3004', description: 'Medicaments in measured doses', keywords: ['medicine', 'tablet', 'capsule', 'medicament'] },
  { code: '3303', description: 'Perfumes and toilet waters', keywords: ['perfume', 'fragrance', 'toilet water'] },
  { code: '3304', description: 'Beauty and skin-care preparations', keywords: ['cosmetic', 'makeup', 'cream', 'lotion', 'lipstick'] },
  { code: '3305', description: 'Hair preparations', keywords: ['shampoo', 'conditioner', 'hair oil', 'hair serum'] },
  { code: '3926', description: 'Other articles of plastics', keywords: ['plastic product', 'plastic item', 'plastic accessory'] },
  { code: '4202', description: 'Bags, cases, wallets and similar containers', keywords: ['bag', 'handbag', 'backpack', 'wallet', 'suitcase', 'case'] },
  { code: '4819', description: 'Cartons, boxes and packing containers of paper', keywords: ['carton', 'paper box', 'packing box'] },
  { code: '4901', description: 'Printed books and brochures', keywords: ['book', 'textbook', 'brochure', 'catalogue'] },
  { code: '6109', description: 'Knitted T-shirts and vests', keywords: ['t shirt', 'tshirt', 'tee', 'vest'] },
  { code: '6110', description: 'Knitted sweaters, pullovers and cardigans', keywords: ['sweater', 'pullover', 'cardigan', 'hoodie'] },
  { code: '6203', description: "Men's suits, jackets and trousers", keywords: ['mens suit', 'men suit', 'mens jacket', 'men trouser', 'mens trouser'] },
  { code: '6204', description: "Women's suits, jackets, dresses and skirts", keywords: ['women suit', 'womens suit', 'dress', 'skirt', 'womens jacket'] },
  { code: '6205', description: "Men's shirts", keywords: ['mens shirt', 'men shirt', 'formal shirt'] },
  { code: '6206', description: "Women's blouses and shirts", keywords: ['womens shirt', 'women shirt', 'blouse'] },
  { code: '6307', description: 'Other made-up textile articles', keywords: ['cloth mask', 'textile article', 'cleaning cloth'] },
  { code: '6403', description: 'Footwear with leather uppers', keywords: ['leather shoe', 'leather footwear', 'formal shoe'] },
  { code: '6404', description: 'Footwear with textile uppers', keywords: ['sports shoe', 'sneaker', 'textile shoe', 'canvas shoe'] },
  { code: '7113', description: 'Articles of jewellery', keywords: ['jewellery', 'jewelry', 'ring', 'necklace', 'bracelet'] },
  { code: '7323', description: 'Household articles of iron or steel', keywords: ['steel utensil', 'steel bottle', 'steel kitchen', 'iron household'] },
  { code: '8471', description: 'Computers and data-processing machines', keywords: ['computer', 'laptop', 'desktop', 'computer server'] },
  { code: '8504', description: 'Electrical transformers, power supplies and chargers', keywords: ['charger', 'power adapter', 'power supply', 'transformer'] },
  { code: '8517', description: 'Telephones, smartphones and communication apparatus', keywords: ['mobile phone', 'smartphone', 'telephone', 'router', 'modem'] },
  { code: '8518', description: 'Microphones, speakers, headphones and earphones', keywords: ['earphone', 'headphone', 'speaker', 'microphone', 'earbuds'] },
  { code: '8528', description: 'Monitors, projectors and televisions', keywords: ['monitor', 'television', 'tv', 'projector'] },
  { code: '9403', description: 'Other furniture and parts', keywords: ['furniture', 'table', 'chair', 'cabinet', 'desk'] },
  { code: '9503', description: 'Toys, models and puzzles', keywords: ['toy', 'doll', 'puzzle', 'model kit'] },
]

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export const getHsnSuggestions = (productName: string, limit = 5): HsnSuggestion[] => {
  const query = normalize(productName)
  if (query.length < 2) return []

  const queryTokens = query.split(' ').filter((token) => token.length > 1)
  return HSN_CATALOG.map((item) => {
    const terms = item.keywords.map(normalize)
    const exactPhrase = terms.some((term) => query.includes(term) || term.includes(query))
    const tokenMatches = queryTokens.filter((token) =>
      terms.some((term) => term.split(' ').some((part) => part.startsWith(token) || token.startsWith(part))),
    ).length
    return { item, score: (exactPhrase ? 100 : 0) + tokenMatches }
  })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score || left.item.code.localeCompare(right.item.code))
    .slice(0, limit)
    .map(({ item }) => item)
}

export const isValidHsnCode = (value: unknown) => /^\d{4,8}$/.test(String(value ?? '').trim())
