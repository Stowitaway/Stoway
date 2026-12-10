// Reddit-style random display names, used wherever another user's real name
// must stay hidden (before a booking is accepted). Derived from the user id,
// so the same person always gets the same name and nothing extra is stored.

const ADJECTIVES = [
  "Amber", "Brave", "Calm", "Clever", "Cosy", "Daring", "Gentle", "Golden",
  "Happy", "Honest", "Jolly", "Kind", "Lucky", "Mellow", "Nimble", "Patient",
  "Quiet", "Rapid", "Sunny", "Swift", "Tidy", "Trusty", "Witty", "Zesty",
];

const ANIMALS = [
  "Badger", "Beaver", "Bison", "Falcon", "Fox", "Hedgehog", "Heron", "Ibex",
  "Lynx", "Marmot", "Marten", "Otter", "Owl", "Panda", "Puffin", "Raven",
  "Robin", "Seal", "Squirrel", "Stork", "Swan", "Walrus", "Wolf", "Wren",
];

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function pseudonym(userId) {
  if (!userId) return "";
  const h = hash(String(userId));
  const adjective = ADJECTIVES[h % ADJECTIVES.length];
  const animal = ANIMALS[Math.floor(h / ADJECTIVES.length) % ANIMALS.length];
  const number = Math.floor(h / (ADJECTIVES.length * ANIMALS.length)) % 100;
  return `${adjective}${animal}${number}`;
}
