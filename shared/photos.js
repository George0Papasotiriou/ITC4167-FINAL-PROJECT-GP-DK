/**
 * Real photography from Unsplash (https://unsplash.com/license), hotlinked from
 * images.unsplash.com as Unsplash recommends. Shared by server (seed) and client.
 */
export const UNSPLASH = 'https://images.unsplash.com';

export function photoUrl(id, w = 800, h) {
  if (!id) return null;
  if (id.startsWith('data:') || id.startsWith('http')) return id;
  return `${UNSPLASH}/${id}?auto=format&fit=crop&w=${w}${h ? `&h=${h}` : ''}&q=72`;
}

export function photoSrcSet(id, ratio) {
  if (!id || id.startsWith('data:') || id.startsWith('http')) return undefined;
  return [400, 700, 1000, 1400].map((w) => `${photoUrl(id, w, ratio ? Math.round(w / ratio) : undefined)} ${w}w`).join(', ');
}

export const CATEGORY_PHOTOS = {
  electronics: ['photo-1560209617-059c0bd661ba', 'photo-1496181133206-80ce9b88a853', 'photo-1505740420928-5e560c06d30e'],
  appliances: ['photo-1585659722983-3a675dabf23d', 'photo-1686644823126-7ed947386b77', 'photo-1643114786355-ff9e52736eab'],
  furniture: ['photo-1580480055273-228ff5388ef8', 'photo-1586023492125-27b2c045efd7', 'photo-1573866926487-a1865558a9cf'],
  clothing: ['photo-1611312449408-fcece27cdbb7', 'photo-1567113463300-102a7eb3cb26', 'photo-1542291026-7eec264c27ff'],
  books_media: ['photo-1610116306796-6fea9f4fae38', 'photo-1593430980369-68efc5a5eb34', 'photo-1669801158950-f663cf15298c'],
  toys: ['photo-1587654780291-39c9404d746b', 'photo-1703581698778-2224c729135b', 'photo-1618842676088-c4d48a6a7c9d'],
  bikes_sports: ['photo-1523740856324-f2ce89135981', 'photo-1532298229144-0ec0c57515c7', 'photo-1578509557315-37510239a203'],
  kitchenware: ['photo-1592156328697-079f6ee0cfa5', 'photo-1571987530791-58e3e7744d99', 'photo-1591632288574-a387f820a1ca'],
  plastic: ['photo-1616118132534-381148898bb4', 'photo-1571727153934-b9e0059b7ab2', 'photo-1536939459926-301728717817'],
  glass: ['photo-1622428051717-dcd8412959de', 'photo-1594813591867-02e797aa4581', 'photo-1645871317023-00ca188755de'],
  metal: ['photo-1696739696228-eee49592ff07', 'photo-1696739696220-8d2e27465662', 'photo-1593023669551-3c9cb301ce81'],
  paper: ['photo-1577705998148-6da4f3963bc8', 'photo-1656543802898-41c8c46683a7', 'photo-1766040923580-16ad32fae8b4'],
  batteries: ['photo-1619641805634-b867f535071c'],
};

// keyword → photo, checked in order against an item title
const TITLE_PHOTOS = [
  ['armchair', 'photo-1586023492125-27b2c045efd7'], ['sofa', 'photo-1573866926487-a1865558a9cf'], ['chesterfield', 'photo-1573866926487-a1865558a9cf'],
  ['bookshelf', 'photo-1593430980369-68efc5a5eb34'], ['billy', 'photo-1593430980369-68efc5a5eb34'], ['desk', 'photo-1519219788971-8d9797e0928e'],
  ['lamp', 'photo-1507473885765-e6ed057f782c'], ['chair', 'photo-1506439773649-6e0eb8cfb237'], ['table', 'photo-1506968430777-bf7784a87f23'],
  ['kindle', 'photo-1610731826702-6ded935d39a2'], ['e-reader', 'photo-1610731826702-6ded935d39a2'], ['tablet', 'photo-1610731826702-6ded935d39a2'],
  ['headphone', 'photo-1505740420928-5e560c06d30e'], ['keyboard', 'photo-1618384887929-16ec33fab9ef'], ['laptop', 'photo-1496181133206-80ce9b88a853'],
  ['macbook', 'photo-1496181133206-80ce9b88a853'], ['speaker', 'photo-1623503664086-475867ec20b3'], ['router', 'photo-1563770660941-20978e870e26'],
  ['phone', 'photo-1560209617-059c0bd661ba'], ['road bike', 'photo-1532298229144-0ec0c57515c7'], ['bike', 'photo-1523740856324-f2ce89135981'],
  ['yoga', 'photo-1763004871583-4183d64096b1'], ['boots', 'photo-1575987116913-e96e7d490b8a'], ['shoes', 'photo-1542291026-7eec264c27ff'],
  ['sneaker', 'photo-1606107557195-0e29a4b5b4aa'], ['denim', 'photo-1543076447-215ad9ba6923'], ['sweater', 'photo-1582719188393-bb71ca45dbb9'],
  ['coat', 'photo-1611312449408-fcece27cdbb7'], ['jacket', 'photo-1611312449408-fcece27cdbb7'], ['t-shirt', 'photo-1567113463300-102a7eb3cb26'],
  ['dress', 'photo-1542060748-10c28b62716f'], ['nespresso', 'photo-1616388761741-a5936c6f61f6'], ['espresso', 'photo-1616388761741-a5936c6f61f6'],
  ['coffee', 'photo-1616388761741-a5936c6f61f6'], ['moka', 'photo-1738520420652-0c47cea3922b'], ['kettle', 'photo-1643114786355-ff9e52736eab'],
  ['toaster', 'photo-1686644823126-7ed947386b77'], ['microwave', 'photo-1585659722983-3a675dabf23d'], ['skillet', 'photo-1592156328697-079f6ee0cfa5'],
  ['pan', 'photo-1592156328697-079f6ee0cfa5'], ['plates', 'photo-1591632288574-a387f820a1ca'], ['pot', 'photo-1571987530791-58e3e7744d99'],
  ['lego', 'photo-1587654780291-39c9404d746b'], ['train', 'photo-1703581698778-2224c729135b'], ['wooden', 'photo-1703581698778-2224c729135b'],
  ['vinyl', 'photo-1669801158950-f663cf15298c'], ['textbook', 'photo-1610116306796-6fea9f4fae38'], ['novel', 'photo-1610116306796-6fea9f4fae38'],
  ['book', 'photo-1610116306796-6fea9f4fae38'], ['jar', 'photo-1645871317023-00ca188755de'], ['wine', 'photo-1594813591867-02e797aa4581'],
  ['bottle', 'photo-1616118132534-381148898bb4'], ['cans', 'photo-1696739696228-eee49592ff07'], ['aluminium', 'photo-1696739696228-eee49592ff07'],
  ['box', 'photo-1577705998148-6da4f3963bc8'], ['cardboard', 'photo-1577705998148-6da4f3963bc8'], ['batter', 'photo-1619641805634-b867f535071c'],
];

export function photoFor(title = '', category = 'electronics', seed = 0) {
  const t = title.toLowerCase();
  for (const [k, id] of TITLE_PHOTOS) if (t.includes(k)) return id;
  const list = CATEGORY_PHOTOS[category] || CATEGORY_PHOTOS.electronics;
  return list[Math.abs(seed) % list.length];
}

export const PARTNER_PHOTOS = {
  recycling_center: ['photo-1611284446314-60a58ac0deb9', 'photo-1777537915230-be1d2ab6a63f', 'photo-1708045692324-160e2302d67b'],
  repair_shop: ['photo-1550041473-d296a3a8a18a', 'photo-1517420704952-d9f39e95b43e', 'photo-1675798227643-da319f8ee8f7', 'photo-1466027397211-20d0f2449a3f'],
  charity: ['photo-1604072374690-0e7d7bddd54e', 'photo-1542060748-10c28b62716f', 'photo-1604176354204-9268737828e4'],
  second_hand: ['photo-1520006403909-838d6b92c22e', 'photo-1582719188393-bb71ca45dbb9', 'photo-1637228393246-c38a4b3d2011'],
  courier: ['photo-1745407863651-e7c49ef1c8df', 'photo-1671387863866-90072d09b11d'],
};

export const SCENE_PHOTOS = {
  flea: 'photo-1784897390386-ed76ed8f79d6',
  athens: 'photo-1602769247692-126fdf1f1da6',
  books: 'photo-1516382461343-35e1ba016e01',
  stereo: 'photo-1623503664086-475867ec20b3',
  repair: 'photo-1550041473-d296a3a8a18a',
  bikeRepair: 'photo-1675798227643-da319f8ee8f7',
  donation: 'photo-1604072374690-0e7d7bddd54e',
  bins: 'photo-1777537915230-be1d2ab6a63f',
  thrift: 'photo-1520006403909-838d6b92c22e',
  sewing: 'photo-1578353022142-09264fd64295',
};
