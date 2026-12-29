// Builds store search links from store-config.js. Pure functions, tested in Node.

export function searchQuery(product) {
  const brand = String(product.brands || '').split(',')[0].trim();
  const name = String(product.product_name || '').trim();
  const q = name.toLowerCase().startsWith(brand.toLowerCase()) ? name : `${brand} ${name}`;
  return q.replace(/\s+/g, ' ').trim();
}

export function hasAffiliate(store) {
  const a = store.affiliate || {};
  return Boolean((a.param && a.code && String(a.code).trim()) || (a.urlTemplate && String(a.urlTemplate).trim()));
}

export function buildStoreUrl(store, query) {
  // "/" would break path-style search URLs (DoorDash), so turn it into a space.
  const encoded = encodeURIComponent(query.replace(/\//g, ' ').trim());
  let url = store.searchUrl.replace('{query}', encoded);
  const a = store.affiliate || {};
  if (a.param && a.code && String(a.code).trim()) {
    const u = new URL(url);
    u.searchParams.set(a.param, String(a.code).trim());
    url = u.toString();
  }
  if (a.urlTemplate && String(a.urlTemplate).trim()) {
    url = String(a.urlTemplate).trim().replace('{url}', encodeURIComponent(url));
  }
  return url;
}

export function buildStoreLinks(product, stores) {
  const query = searchQuery(product);
  if (!query) return [];
  return stores.filter((s) => s.enabled).map((s) => ({ id: s.id, name: s.name, url: buildStoreUrl(s, query) }));
}

// Disclosure lines to show next to the links. Empty while no affiliate code is set.
export function disclosureLines(stores, generalDisclosure) {
  const active = stores.filter((s) => s.enabled && hasAffiliate(s));
  if (!active.length) return [];
  return [generalDisclosure, ...active.map((s) => s.requiredDisclosure).filter(Boolean)];
}
