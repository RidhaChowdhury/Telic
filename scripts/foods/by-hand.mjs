/**
 * Bare names that no rule can decide, looked at by hand: the row, by its source and USDA's words, and why it may have
 * the name. plain.mjs asks for a line here when a food is also made another way and USDA has no plain row of it that is
 * independent, or one whose calories differ. A line that no food needs stops the build.
 */
export const BY_HAND = {
  'survey: Fish, NS as to type, steamed': 'fish and salt. The other cooked fish without fat is canned',
  'survey: Fish, catfish, steamed': 'fish and salt. The two cooked rows of SR Legacy are a farmed (144) and a wild fish (105)',
  'legacy: Chicken, liver, all classes, cooked, simmered': 'simmered in water. The other cooked row is pan-fried',
  'survey: Fish, bass, steamed': 'fish and salt, and no other cooked bass without fat',
  'survey: Fish, pompano, steamed': 'fish and salt, and no other cooked pompano without fat',
  'survey: Pork, chop, lean and fat eaten': 'the survey has a chop only as eaten, and SR Legacy tells them apart by cut',
  'survey: Pork, chop, lean only eaten': 'the same',
  'survey: Ice cream, NFS': 'a mix of vanilla and chocolate ice cream, which is what the name says',
  'survey: Chicken tenders or strips, NFS': 'tenders are breaded by what they are',
  'survey: Egg omelet or scrambled egg, with tomatoes and dark-green vegetables, NS as to fat':
    'a dish, cooked with fat as omelets are',
  'survey: Beans, from dried, NS as to type, no added fat': 'no fat by its own words',
  'survey: Soybean curd': 'tofu as it is bought',
  'survey: Pretzels, hard, NFS': 'a baked snack with no plainer kind',
  'survey: Potato, scalloped, from fresh': 'a dish made with butter and milk',
  'survey: Potato, home fries, from fresh': 'fried by what they are',
  'survey: Potato, mashed, from fresh, made with milk': 'the name says the milk, and the plain row has no fat',
  'survey: Potato tots, frozen, baked': 'fried before they are frozen',
  'survey: Pickles, NFS': 'a mix of pickles, none cooked',
  'survey: Macaroni or noodles with cheese': 'a dish. The row it is far from is the canned one',
  'survey: Pancakes, plain': 'a batter has oil and sugar in it',
  'survey: Lasagna with meat': 'a dish. The others are frozen and canned',
  'survey: Potato, hash brown, NFS': 'fried by what they are',
  'legacy: Buckwheat groats, roasted, cooked': 'boiled after roasting. The other cooked groats have butter or oil',
  'legacy: Candies, semisweet chocolate': 'sweetened by what it is',
  'survey: Waffle, plain, frozen':
    'The one other row, the survey\'s "Waffle, plain" (373), is made from a mix with oil and sugar. This is the toaster one.',
  'survey: Soup, chicken noodle': "The survey's all-kinds figure (53). Its canned row (42) is one maker's kind of it.",
  'survey: Soup, tomato, canned': 'Canned soup (34) is what is bought. The row beside it (19) is a thin home-made one.',
  'legacy: Mollusks, oyster, eastern, wild, cooked, moist heat':
    'Steamed or boiled oysters. The plain rows beside it are canned or cooked dry (68 to 79).',
  'legacy: Falafel, home-prepared': "The survey's own row (514) takes up far more frying oil and does not say so.",
};
