import { env } from 'cloudflare:workers';
import catalogData from '../../../public/catalog.json';
import reviewCatalogData from '../../../public/catalog-products.json';
import reviewKitsData from '../../../public/kits.json';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

type Dict = Record<string, unknown>;
type User = { id: number; name: string; email: string; whatsapp: string | null; role: string; csrf: string; requested_role: string | null; approval_status: string };
type Order = { id: string; user_id: number; address_json: string; subtotal_cents: number; shipping_cents: number; total_cents: number; status: string; mp_preference_id: string | null; mp_order_id: string | null; mp_payment_id: string | null; payment_method: string | null; created_at: number; updated_at: number };
type CatalogItem = { slug: string; title: string; price_cents: number; original_price_cents?: number; pack_units?: number; approved_for_sale?: boolean; image?: string; alternate_image?: string; angle_background?: string; url?: string; items?: Array<{title:string;quantity:number;slug?:string}> };
type FullProduct = {
  slug: string;
  title: string;
  category: string;
  brand?: string;
  image: string;
  description?: string;
  benefits?: string[];
  specifications?: Record<string, unknown>;
  tiers: Array<{ quantity: number; unit_price_cents: number; total_cents: number; original_unit_price_cents: number; original_total_cents: number }>;
  gallery?: string[];
  angle_background?: string;
  card_media?: string;
  nutrition_image?: string;
  price_cents?: number;
  original_price_cents?: number;
  items?: Array<{ slug?: string; title: string; quantity: number }>;
};
const baseRegularProducts = reviewCatalogData as unknown as FullProduct[];
const baseKits = reviewKitsData as unknown as FullProduct[];
const baseFlatMap = new Map((catalogData as CatalogItem[]).map(p => [p.slug, p]));
const baseSlugSet = new Set([...baseRegularProducts.map(p => p.slug), ...baseKits.map(k => k.slug)]);

let storeTablesReady = false;
async function ensureStoreTables(db: D1Database) {
  if (storeTablesReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS store_products (slug TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'product', active INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0, data_json TEXT NOT NULL, updated_at INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS store_media (id TEXT PRIMARY KEY, content_type TEXT NOT NULL, data_base64 TEXT NOT NULL, created_at INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS melhor_envio_settings (id INTEGER PRIMARY KEY CHECK(id=1), token_ciphertext TEXT, token_iv TEXT, sandbox INTEGER NOT NULL DEFAULT 0, sender_json TEXT NOT NULL DEFAULT '{}', account_label TEXT, updated_at INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS melhor_envio_shipments (order_id TEXT PRIMARY KEY, me_cart_id TEXT, service_id INTEGER, service_name TEXT, price_cents INTEGER, status TEXT NOT NULL DEFAULT 'cart', tracking TEXT, print_url TEXT, updated_at INTEGER NOT NULL)`),
  ]);
  storeTablesReady = true;
}

type MelhorEnvioSender = {
  name: string;
  phone: string;
  email: string;
  document: string;
  cep: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
};
type MelhorEnvioSettingsRow = {
  token_ciphertext: string | null;
  token_iv: string | null;
  sandbox: number;
  sender_json: string;
  account_label: string | null;
};
type MelhorEnvioShipmentRow = {
  order_id: string;
  me_cart_id: string | null;
  service_id: number | null;
  service_name: string | null;
  price_cents: number | null;
  status: string;
  tracking: string | null;
  print_url: string | null;
};

async function encryptSecretValue(value: string) {
  const raw = telegramEncryptionKey();
  if (!raw) throw Error('Chave de criptografia do servidor indisponível.');
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = random(12);
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value)));
  let bin = '';
  for (let i = 0; i < encrypted.length; i++) bin += String.fromCharCode(encrypted[i]);
  return { ciphertext: btoa(bin), iv: hex(iv) };
}
async function decryptSecretValue(ciphertext: string | null, ivHex: string | null) {
  const raw = telegramEncryptionKey();
  if (!raw || !ciphertext || !ivHex) return '';
  try {
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const iv = Uint8Array.from(ivHex.match(/../g) || [], p => parseInt(p, 16));
    const bin = atob(ciphertext);
    const data = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data));
  } catch { return ''; }
}
const DEFAULT_ME_SENDER: MelhorEnvioSender = {
  name: 'Lucof Suplementos',
  phone: '62981904367',
  email: 'kayo.ribeiro.90@gmail.com',
  document: '63160079000138',
  cep: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: 'Goiânia',
  state: 'GO',
};
async function getMelhorEnvioConfig(db: D1Database) {
  await ensureStoreTables(db);
  const row = await db.prepare('SELECT token_ciphertext,token_iv,sandbox,sender_json,account_label FROM melhor_envio_settings WHERE id=1').first<MelhorEnvioSettingsRow>();
  const envToken = secret('MELHOR_ENVIO_TOKEN');
  const dbToken = row ? await decryptSecretValue(row.token_ciphertext, row.token_iv) : '';
  const bearer = dbToken || envToken || '';
  let sender: MelhorEnvioSender = { ...DEFAULT_ME_SENDER };
  if (row?.sender_json) {
    try { sender = { ...DEFAULT_ME_SENDER, ...(JSON.parse(row.sender_json) as Partial<MelhorEnvioSender>) }; } catch {}
  }
  const sandbox = row ? row.sandbox === 1 : false;
  const baseUrl = sandbox ? 'https://sandbox.melhorenvio.com.br/api/v2' : 'https://melhorenvio.com.br/api/v2';
  return { configured: !!bearer, token: bearer, sandbox, baseUrl, sender, account_label: row?.account_label || null };
}
async function meApi(cfg: { token: string; baseUrl: string }, endpoint: string, method = 'GET', payload?: unknown) {
  const res = await fetch(`${cfg.baseUrl}${endpoint}`, {
    method,
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'Lucof Suplementos (contato@lucof.com.br)',
    },
    ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
  });
  const text = await res.text();
  let parsed: unknown = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  if (!res.ok) {
    const obj = parsed as Record<string, unknown> | null;
    const msg = String(obj?.message || obj?.error || `Erro Melhor Envio (HTTP ${res.status})`);
    throw Error(msg);
  }
  return parsed;
}

function buildTiersForPrice(unitPriceCents: number, originalUnitPriceCents: number, isKit: boolean) {
  const orig = Math.max(originalUnitPriceCents || unitPriceCents, unitPriceCents);
  if (isKit) {
    const t1 = unitPriceCents;
    const t2 = Math.round(unitPriceCents * 2 * 0.875);
    const t3 = Math.round(unitPriceCents * 3 * 0.75);
    return [
      { quantity: 1, unit_price_cents: t1, total_cents: t1, original_unit_price_cents: orig, original_total_cents: orig },
      { quantity: 2, unit_price_cents: Math.round(t2 / 2), total_cents: t2, original_unit_price_cents: orig, original_total_cents: orig * 2 },
      { quantity: 3, unit_price_cents: Math.round(t3 / 3), total_cents: t3, original_unit_price_cents: orig, original_total_cents: orig * 3 },
    ];
  }
  const t1 = unitPriceCents;
  const t2 = Math.round(unitPriceCents * 2 * 0.9);
  const t3 = Math.round(unitPriceCents * 3 * 0.8);
  return [
    { quantity: 1, unit_price_cents: t1, total_cents: t1, original_unit_price_cents: orig, original_total_cents: orig },
    { quantity: 2, unit_price_cents: Math.round(t2 / 2), total_cents: t2, original_unit_price_cents: orig, original_total_cents: orig * 2 },
    { quantity: 3, unit_price_cents: Math.round(t3 / 3), total_cents: t3, original_unit_price_cents: orig, original_total_cents: orig * 3 },
  ];
}

function productToFlatEntries(p: FullProduct, isKit: boolean): CatalogItem[] {
  const tiers = Array.isArray(p.tiers) && p.tiers.length ? p.tiers : buildTiersForPrice(p.price_cents || 0, p.original_price_cents || 0, isKit);
  return tiers.map(tier => {
    const sku = `${p.slug}--${tier.quantity}`;
    const existingFlat = baseFlatMap.get(sku);
    const suffix = isKit ? (tier.quantity === 1 ? '1 kit' : `${tier.quantity} kits`) : (tier.quantity === 1 ? '1 unidade' : `${tier.quantity} unidades`);
    return {
      slug: sku,
      title: `${p.title} — ${suffix}`,
      price_cents: tier.total_cents,
      original_price_cents: tier.original_total_cents,
      pack_units: tier.quantity,
      approved_for_sale: true,
      image: p.image,
      alternate_image: p.gallery?.[1] || existingFlat?.alternate_image,
      angle_background: p.angle_background || existingFlat?.angle_background,
      url: `/catalogo/produto.html?slug=${encodeURIComponent(p.slug)}`,
      ...(p.items?.length ? { items: p.items } : {}),
    };
  });
}

async function getDynamicCatalog(db: D1Database, includeInactive = false) {
  await ensureStoreTables(db);
  const rows = await db.prepare('SELECT slug,kind,active,deleted,data_json,updated_at FROM store_products ORDER BY updated_at DESC').all<{ slug: string; kind: string; active: number; deleted: number; data_json: string; updated_at: number }>();
  const overrides = new Map(rows.results.map(r => [r.slug, r]));
  const regular: Array<FullProduct & { _meta?: { active: boolean; deleted: boolean; is_base: boolean; is_edited: boolean; updated_at?: number } }> = [];
  const kits: Array<FullProduct & { _meta?: { active: boolean; deleted: boolean; is_base: boolean; is_edited: boolean; updated_at?: number } }> = [];

  for (const base of baseRegularProducts) {
    const ov = overrides.get(base.slug);
    if (ov) {
      if (!includeInactive && (ov.deleted || !ov.active)) continue;
      try {
        const parsed = JSON.parse(ov.data_json) as FullProduct;
        regular.push({ ...base, ...parsed, slug: base.slug, ...(includeInactive ? { _meta: { active: !!ov.active, deleted: !!ov.deleted, is_base: true, is_edited: true, updated_at: ov.updated_at } } : {}) });
      } catch {
        regular.push({ ...base, ...(includeInactive ? { _meta: { active: true, deleted: false, is_base: true, is_edited: false } } : {}) });
      }
    } else {
      regular.push({ ...base, ...(includeInactive ? { _meta: { active: true, deleted: false, is_base: true, is_edited: false } } : {}) });
    }
  }
  for (const base of baseKits) {
    const ov = overrides.get(base.slug);
    if (ov) {
      if (!includeInactive && (ov.deleted || !ov.active)) continue;
      try {
        const parsed = JSON.parse(ov.data_json) as FullProduct;
        kits.push({ ...base, ...parsed, slug: base.slug, category: 'Kits', ...(includeInactive ? { _meta: { active: !!ov.active, deleted: !!ov.deleted, is_base: true, is_edited: true, updated_at: ov.updated_at } } : {}) });
      } catch {
        kits.push({ ...base, ...(includeInactive ? { _meta: { active: true, deleted: false, is_base: true, is_edited: false } } : {}) });
      }
    } else {
      kits.push({ ...base, ...(includeInactive ? { _meta: { active: true, deleted: false, is_base: true, is_edited: false } } : {}) });
    }
  }
  for (const row of rows.results) {
    if (baseSlugSet.has(row.slug)) continue;
    if (!includeInactive && (row.deleted || !row.active)) continue;
    try {
      const parsed = JSON.parse(row.data_json) as FullProduct;
      const entry = { ...parsed, slug: row.slug, ...(includeInactive ? { _meta: { active: !!row.active, deleted: !!row.deleted, is_base: false, is_edited: false, updated_at: row.updated_at } } : {}) };
      if (row.kind === 'kit') kits.unshift(entry);
      else regular.unshift(entry);
    } catch {}
  }

  const flat: CatalogItem[] = [];
  for (const p of regular) flat.push(...productToFlatEntries(p, false));
  for (const k of kits) flat.push(...productToFlatEntries(k, true));
  const flatMap = new Map(flat.map(item => [item.slug, item]));
  return { products: regular, kits, flat, flatMap };
}

function slugifyProduct(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'produto-lucof';
}

const products = baseFlatMap;
type CheckoutItem = { sku: string; title: string; order_title: string; quantity: number; unit_price_cents: number };
function applyProgressivePricing(rawItems: Array<CheckoutItem & { loose_eligible: boolean }>) {
  const closed: CheckoutItem[] = [];
  const looseUnits: Array<{ sku: string; title: string; order_title: string; unit_price_cents: number; net_price_cents: number }> = [];
  for (const item of rawItems) {
    if (!item.loose_eligible) {
      closed.push({ sku: item.sku, title: item.title, order_title: item.order_title, quantity: item.quantity, unit_price_cents: item.unit_price_cents });
    } else {
      for (let i = 0; i < item.quantity; i++) {
        looseUnits.push({ sku: item.sku, title: item.title, order_title: item.order_title, unit_price_cents: item.unit_price_cents, net_price_cents: item.unit_price_cents });
      }
    }
  }
  looseUnits.sort((a, b) => a.unit_price_cents - b.unit_price_cents);
  const applyGroupDiscount = (group: typeof looseUnits, factor: number) => {
    const groupSum = group.reduce((s, u) => s + u.unit_price_cents, 0);
    const groupFinal = Math.round(groupSum * factor);
    const groupDiscount = groupSum - groupFinal;
    if (groupSum <= 0 || groupDiscount <= 0) return;
    const shares = group.map((u, idx) => {
      const exact = (u.unit_price_cents * groupDiscount) / groupSum;
      const floored = Math.floor(exact);
      return { idx, floored, rem: exact - floored };
    });
    const remaining = groupDiscount - shares.reduce((s, x) => s + x.floored, 0);
    shares.sort((a, b) => b.rem - a.rem || a.idx - b.idx);
    for (let i = 0; i < remaining; i++) shares[i].floored += 1;
    for (const share of shares) {
      group[share.idx].net_price_cents = group[share.idx].unit_price_cents - share.floored;
    }
  };
  const trioCount = Math.floor(looseUnits.length / 3);
  for (let t = 0; t < trioCount; t++) applyGroupDiscount(looseUnits.slice(t * 3, t * 3 + 3), 0.8);
  if (looseUnits.length % 3 === 2) applyGroupDiscount(looseUnits.slice(trioCount * 3, trioCount * 3 + 2), 0.9);
  const groupedLoose = new Map<string, CheckoutItem>();
  for (const u of looseUnits) {
    const k = `${u.sku}::${u.net_price_cents}`;
    const existing = groupedLoose.get(k);
    if (existing) existing.quantity += 1;
    else groupedLoose.set(k, { sku: u.sku, title: u.title, order_title: u.order_title, quantity: 1, unit_price_cents: u.net_price_cents });
  }
  const items = [...closed, ...groupedLoose.values()];
  const subtotal = items.reduce((sum, item) => sum + item.unit_price_cents * item.quantity, 0);
  return { items, subtotal };
}
const reviewProducts = new Map(([...reviewCatalogData,...reviewKitsData] as Array<{slug:string;title:string}>).map(p => [p.slug,p.title]));
const roles = new Set(['cliente', 'revendedor_base', 'revendedor_premium', 'administrador']);
const cookieName = 'lucof_session';
const now = () => Math.floor(Date.now() / 1000);
const config = () => env as unknown as Record<string, string | D1Database | R2Bucket | undefined>;
const database = () => { const db = config().DB as D1Database | undefined; if (!db) throw new Error('D1 indisponível'); return db; };
const reviewMediaBucket = () => config().REVIEW_MEDIA as R2Bucket | undefined;
type ReviewMediaItem = { key: string; kind: 'image' | 'video'; content_type: string; size: number };
const REVIEW_MAX_IMAGES = 3;
const REVIEW_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const REVIEW_MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const REVIEW_IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const REVIEW_VIDEO_TYPES: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
let reviewMediaColumnReady = false;
async function ensureReviewMediaColumn(db: D1Database) {
  if (reviewMediaColumnReady) return;
  const info = await db.prepare('PRAGMA table_info(customer_reviews)').all<{ name: string }>();
  if (!info.results.some(col => col.name === 'media_json')) {
    try { await db.prepare('ALTER TABLE customer_reviews ADD COLUMN media_json TEXT').run(); } catch {}
  }
  reviewMediaColumnReady = true;
}
function parseReviewMedia(raw: unknown): ReviewMediaItem[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is ReviewMediaItem =>
      Boolean(item && typeof item.key === 'string' && (item.kind === 'image' || item.kind === 'video') && typeof item.content_type === 'string')
    );
  } catch { return []; }
}
function reviewMediaView(raw: unknown) {
  return parseReviewMedia(raw).map(item => ({
    url: `/api/reviews/media/${encodeURIComponent(item.key)}`,
    kind: item.kind,
    content_type: item.content_type,
  }));
}
function verifyMagicBytes(bytes: Uint8Array, contentType: string): boolean {
  if (bytes.length < 12) return false;
  if (contentType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === 'image/png') return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (contentType === 'image/webp') {
    return bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  }
  if (contentType === 'video/webm') return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (contentType === 'video/mp4' || contentType === 'video/quicktime') {
    return bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
  }
  return false;
}
const secret = (name: string) => String(config()[name] || '');
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const token = (length = 32) => btoa(String.fromCharCode(...random(length))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha256 = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
function validWhatsapp(value: unknown) {
  const digits = String(value || '').replace(/\D/g, '');
  const normalized = /^[1-9]\d9?\d{8}$/.test(digits) ? `55${digits}` : digits;
  return /^55[1-9]\d9?\d{8}$/.test(normalized) ? normalized : '';
}
function validTaxNumber(value: unknown) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!/^(\d{11}|\d{14})$/.test(digits) || /^(\d)\1+$/.test(digits)) return '';
  const check = (length: number, weights: number[]) => {
    const sum = [...digits.slice(0, length)].reduce((total, digit, index) => total + Number(digit) * weights[index], 0);
    const remainder = sum % 11;
    return Number(digits[length]) === (remainder < 2 ? 0 : 11 - remainder);
  };
  if (digits.length === 11) return check(9, [10,9,8,7,6,5,4,3,2]) && check(10, [11,10,9,8,7,6,5,4,3,2]) ? digits : '';
  return check(12, [5,4,3,2,9,8,7,6,5,4,3,2]) && check(13, [6,5,4,3,2,9,8,7,6,5,4,3,2]) ? digits : '';
}
function json(status: number, body: Dict, cookie?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  if (cookie) headers.set('Set-Cookie', cookie);
  return new Response(JSON.stringify(body), { status, headers });
}
function error(status: number, message: string, extra: Dict = {}) { return json(status, { error: message, ...extra }); }
async function passwordHash(password: string, salt?: Uint8Array, iterations = 100000) {
  salt ||= random(16);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const digest = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' }, key, 256));
  return `pbkdf2$${iterations}$${hex(salt)}$${hex(digest)}`;
}
async function verifyPassword(password: string, encoded: string) {
  const [scheme, count, salt, digest] = encoded.split('$');
  if (scheme !== 'pbkdf2' || !['100000','180000'].includes(count) || !/^[0-9a-f]{32}$/.test(salt || '') || !/^[0-9a-f]{64}$/.test(digest || '')) return false;
  const saltBytes = Uint8Array.from(salt.match(/../g)!, pair => parseInt(pair, 16));
  const computed = await passwordHash(password, saltBytes, Number(count));
  const candidate = computed.split('$')[3];
  let diff = 0; for (let i = 0; i < 64; i++) diff |= candidate.charCodeAt(i) ^ digest.charCodeAt(i);
  return diff === 0;
}
function getCookie(req: Request) {
  const match = req.headers.get('cookie')?.match(/(?:^|;\s*)lucof_session=([^;]+)/);
  return match?.[1] || '';
}
async function session(req: Request): Promise<User | null> {
  const raw = getCookie(req); if (!raw) return null;
  return (await database().prepare(`SELECT users.id,users.name,users.email,users.whatsapp,users.role,users.requested_role,users.approval_status,sessions.csrf FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>? AND users.approval_status!='removido'`).bind(await sha256(raw), now()).first<User>()) || null;
}
function publicUser(user: User) { return { id: user.id, name: user.name, email: user.email, whatsapp: user.whatsapp, role: user.role, requested_role: user.requested_role, approval_status: user.approval_status }; }
async function createSession(user: User, req: Request, status = 200) {
  const raw = token(), csrf = token(24);
  await database().prepare('INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES(?,?,?,?)').bind(await sha256(raw), user.id, csrf, now() + 604800).run();
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return json(status, { user: publicUser(user), csrf }, `${cookieName}=${raw}; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=604800`);
}
function requireCsrf(req: Request, user: User | null) { return !!user && !!req.headers.get('x-csrf-token') && req.headers.get('x-csrf-token') === user.csrf; }
function activeAdmin(user: User | null) { return user?.role === 'administrador' && user.approval_status === 'aprovado'; }
function sameOrigin(req: Request) { const origin = req.headers.get('origin'); return !!origin && origin === new URL(req.url).origin; }
async function body(req: Request): Promise<Dict> {
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw Error('Envie dados em JSON.');
  const size = Number(req.headers.get('content-length') || 0); if (size > 10000) throw Error('Dados extensos demais.');
  const value = await req.json(); if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Dados inválidos.'); return value as Dict;
}
function paymentConfig() {
  const base = secret('LUCOF_PUBLIC_BASE_URL');
  return { token: !!secret('MERCADO_PAGO_ACCESS_TOKEN'), webhook_secret: !!secret('MERCADO_PAGO_WEBHOOK_SECRET'), public_url: /^https:\/\/[^/]+/.test(base) && !/localhost|127\.0\.0\.1/.test(base), shipping: /^\d+$/.test(secret('LUCOF_SHIPPING_CENTS') || '0'), catalog: [...products.values()].every(p => p.approved_for_sale === true), enabled: secret('LUCOF_CHECKOUT_ENABLED') === '1' };
}
async function verifyWebhook(req: Request, orderId: string) {
  const signature = Object.fromEntries((req.headers.get('x-signature') || '').split(',').map(x => x.trim().split('=', 2)).filter(x => x.length === 2));
  const timestamp = signature.ts || '', signed = signature.v1 || '', requestId = req.headers.get('x-request-id') || '';
  const secretKey = secret('MERCADO_PAGO_WEBHOOK_SECRET');
  if (!secretKey || !/^ORD[A-Z0-9]{10,60}$/i.test(orderId) || !/^\d+$/.test(timestamp) || !requestId || !/^[0-9a-f]{64}$/i.test(signed)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secretKey), { name:'HMAC', hash:'SHA-256' }, false, ['sign']);
  // Orders chegam em maiúsculas, mas notificações reais também são assinadas com o ID em minúsculas.
  const ids = orderId === orderId.toLowerCase() ? [orderId] : [orderId, orderId.toLowerCase()];
  let valid = false;
  for (const id of ids) {
    const manifest = `id:${id};request-id:${requestId};ts:${timestamp};`;
    const actual = hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(manifest))));
    let diff = 0; for (let i = 0; i < 64; i++) diff |= actual.charCodeAt(i) ^ signed.toLowerCase().charCodeAt(i);
    valid ||= diff === 0;
  }
  return valid;
}
async function paymentWebhook(req: Request) {
  const queryId = new URL(req.url).searchParams.get('data.id') || '';
  const payload = queryId ? null : await req.clone().json().catch(() => null) as Dict | null;
  const data = payload?.data;
  const orderId = queryId || (data && typeof data === 'object' && !Array.isArray(data) ? String((data as Dict).id || '') : '');
  if (!(await verifyWebhook(req, orderId)) || !secret('MERCADO_PAGO_ACCESS_TOKEN')) return error(403, 'Notificação inválida.');
  await syncOrder(orderId);
  return json(200, { ok:true });
}
async function syncOrder(mpOrderId: string, expectedOrderId?: string) {
  if (!/^ORD[A-Z0-9]{10,60}$/i.test(mpOrderId) || !secret('MERCADO_PAGO_ACCESS_TOKEN')) return;
  const row = await database().prepare('SELECT * FROM orders WHERE mp_order_id=?').bind(mpOrderId).first<Order>();
  if (!row || (expectedOrderId && expectedOrderId !== row.id)) return;
  const response = await fetch(`https://api.mercadopago.com/v1/orders/${encodeURIComponent(mpOrderId)}`, { headers: { Authorization: `Bearer ${secret('MERCADO_PAGO_ACCESS_TOKEN')}` } });
  if (!response.ok) throw Error('Falha ao consultar pagamento.');
  const order = await response.json() as Dict;
  if (String(order.id) !== mpOrderId || String(order.external_reference) !== row.id || String(order.currency) !== 'BRL' || Math.round(Number(order.total_amount) * 100) !== row.total_cents) return;
  if (order.status === 'processed' && (order.status_detail !== 'accredited' || Math.round(Number(order.total_paid_amount) * 100) !== row.total_cents)) return;
  const status = ({ created:'aguardando_pagamento', processing:'aguardando_pagamento', action_required:'aguardando_pagamento', processed:'pago', failed:'recusado', canceled:'cancelado', refunded:'reembolsado' } as Record<string,string>)[String(order.status || '')];
  if (!status) return;
  if (row.status === 'pago' && !['pago','reembolsado','contestacao'].includes(status)) return;
  if (['reembolsado','contestacao'].includes(row.status)) return;
  const payments = (order.transactions as { payments?: Array<{ id?: string; payment_method?: { type?: string } }> } | undefined)?.payments || [];
  const payment = payments[payments.length - 1];
  await database().prepare('UPDATE orders SET status=?,mp_payment_id=?,payment_method=?,updated_at=? WHERE id=?').bind(status, String(payment?.id || ''), String(payment?.payment_method?.type || ''), now(), row.id).run();
  if (status === 'recusado' && row.status !== 'recusado') await recordCheckoutAlert(row.user_id, row.id, 'Pagamento recusado pelo Mercado Pago', row.total_cents);
  if (status !== row.status) {
    const event = ({pago:'pagamento_aprovado',recusado:'pagamento_recusado',cancelado:'pedido_cancelado',reembolsado:'pagamento_reembolsado'} as Record<string,string>)[status];
    if (event) await recordTelegramNotification(row.user_id,row.id,event,row.total_cents,undefined,String(payment?.payment_method?.type||''));
  }
}
export async function syncPendingOrders() {
  if (!secret('MERCADO_PAGO_ACCESS_TOKEN')) return;
  const pending = await database().prepare("SELECT id,mp_order_id FROM orders WHERE status='aguardando_pagamento' AND mp_order_id IS NOT NULL AND created_at>? ORDER BY created_at DESC LIMIT 20").bind(now() - 14 * 86400).all<{id:string;mp_order_id:string}>();
  for (const order of pending.results) {
    try { await syncOrder(order.mp_order_id, order.id); }
    catch { /* One unavailable order must not stop the remaining checks. */ }
  }
}
async function addressData(value: Dict) {
  const fields = ['recipient', 'cep', 'street', 'number', 'complement', 'neighborhood', 'city', 'state'];
  const a = Object.fromEntries(fields.map(key => [key, String(value[key] || '').trim()])) as Record<string, string>;
  a.cep = a.cep.replace(/\D/g, ''); a.state = a.state.toUpperCase();
  if (!/^\d{8}$/.test(a.cep) || !/^[A-Z]{2}$/.test(a.state) || ['recipient', 'street', 'neighborhood', 'city'].some(k => a[k].length < 2 || a[k].length > 100) || a.number.length < 1 || a.number.length > 20 || a.complement.length > 100) throw Error('Confira os dados do endereço.');
  return a;
}
async function orderView(row: Order) {
  const { address_json, ...rest } = row;
  const db = database();
  const [itemsRes, fulRes] = await Promise.all([
    db.prepare('SELECT sku,title,quantity,unit_price_cents FROM order_items WHERE order_id=?').bind(row.id).all(),
    db.prepare('SELECT invoice_number,carrier,tracking_number,updated_at FROM fulfillment WHERE order_id=?').bind(row.id).first<{ invoice_number: string | null; carrier: string | null; tracking_number: string | null; updated_at: number | null }>(),
  ]);
  return { ...rest, address: JSON.parse(address_json), items: itemsRes.results, fulfillment: fulRes || null };
}
function whatsappAlertConfigured() {
  return !!secret('LUCOF_WHATSAPP_TOKEN') && /^\d+$/.test(secret('LUCOF_WHATSAPP_PHONE_ID')) && !!validWhatsapp(secret('LUCOF_ALERT_WHATSAPP')) && /^[a-z0-9_]+$/.test(secret('LUCOF_WHATSAPP_TEMPLATE')) && /^v\d+\.\d+$/.test(secret('LUCOF_WHATSAPP_API_VERSION'));
}
type TelegramSettings = {bot_username:string;token_ciphertext:string;token_iv:string;chat_id:string|null;pairing_hash:string|null;pairing_expires_at:number|null};
function telegramEncryptionKey() {
  try { const bytes = Uint8Array.from(atob(secret('LUCOF_TELEGRAM_ENCRYPTION_KEY')),c=>c.charCodeAt(0)); return bytes.length===32?bytes:null; }
  catch { return null; }
}
async function encryptTelegramToken(value:string) {
  const raw = telegramEncryptionKey(); if (!raw) throw Error('Chave de proteção do Telegram indisponível.');
  const key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const iv = random(12), encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value)));
  return {ciphertext:btoa(String.fromCharCode(...encrypted)),iv:hex(iv)};
}
async function decryptTelegramToken(settings:TelegramSettings) {
  const raw = telegramEncryptionKey(); if (!raw) return '';
  try {
    const key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    const iv = Uint8Array.from(settings.token_iv.match(/../g)||[],pair=>parseInt(pair,16));
    const data = Uint8Array.from(atob(settings.token_ciphertext),c=>c.charCodeAt(0));
    return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,data));
  } catch { return ''; }
}
async function telegramCredentials() {
  const envToken = secret('LUCOF_TELEGRAM_BOT_TOKEN'),envChat = secret('LUCOF_TELEGRAM_CHAT_ID');
  if (envToken && /^-?\d+$/.test(envChat)) return {botToken:envToken,chatId:envChat};
  const settings = await database().prepare('SELECT * FROM telegram_settings WHERE id=1').first<TelegramSettings>();
  if (!settings?.chat_id || !/^-?\d+$/.test(settings.chat_id)) return null;
  const botToken = await decryptTelegramToken(settings);
  return botToken?{botToken,chatId:settings.chat_id}:null;
}
async function telegramConfigured() { return !!(await telegramCredentials()); }
type TelegramNotification = {id:number;order_id:string;event:string;details_json:string;delivery_status:string};
async function deliverTelegramNotification(id: number) {
  const credentials = await telegramCredentials(); if (!credentials) return;
  const db = database();
  const claimed = await db.prepare("UPDATE telegram_notifications SET delivery_status='sending' WHERE id=? AND delivery_status IN ('pending','failed')").bind(id).run();
  if (!claimed.meta.changes) return;
  const row = await db.prepare('SELECT * FROM telegram_notifications WHERE id=?').bind(id).first<TelegramNotification>();
  if (!row) return;
  const details = JSON.parse(row.details_json) as {customer_name:string;customer_whatsapp:string;items:Array<{title:string;quantity:number}>;total_cents:number;payment_method?:string;custom_message?:string};
  const label = ({pedido_iniciado:'Pedido iniciado — pagamento pendente',pagamento_aprovado:'Pagamento aprovado',pagamento_recusado:'Pagamento recusado',pedido_cancelado:'Pedido cancelado',pagamento_reembolsado:'Pagamento reembolsado',falha_checkout:'Falha ao iniciar o pagamento',pagamento_indisponivel:'Pagamento indisponível',novo_usuario:'Novo cadastro na loja',nova_avaliacao:'Nova avaliação aguardando aprovação'} as Record<string,string>)[row.event] || row.event;
  const amount = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format((details.total_cents||0)/100);
  const lines = (details.items||[]).map(item => `${item.quantity} × ${item.title}`).join('\n');
  const message = details.custom_message
    ? String(details.custom_message).slice(0,3500)
    : [`Lucof | ${label}`,`Pedido: ${row.order_id}`,`Cliente: ${details.customer_name}`,`WhatsApp: ${details.customer_whatsapp || 'não cadastrado'}`,`Produtos:\n${lines}`,`Total: ${amount}`,details.payment_method ? `Pagamento: ${details.payment_method}` : ''].filter(Boolean).join('\n').slice(0,3500);
  let accepted = false;
  try {
    const response = await fetch(`https://api.telegram.org/bot${credentials.botToken}/sendMessage`, {method:'POST',signal:AbortSignal.timeout(7000),headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:credentials.chatId,text:message})});
    if (response.ok) accepted = (await response.json() as {ok?:boolean}).ok === true;
  } catch { /* A notificação não pode interromper o checkout. */ }
  await db.prepare('UPDATE telegram_notifications SET delivery_status=?,sent_at=? WHERE id=?').bind(accepted?'accepted':'failed',accepted?now():null,id).run();
}
async function recordTelegramEvent(refId:string, event:string, customerName:string, customerWhatsapp:string, customMessage:string) {
  try {
    const db = database();
    const details = { customer_name: customerName, customer_whatsapp: customerWhatsapp || '', items: [], total_cents: 0, custom_message: customMessage };
    await db.prepare('INSERT OR IGNORE INTO telegram_notifications(order_id,event,details_json,created_at) VALUES(?,?,?,?)').bind(refId, event, JSON.stringify(details), now()).run();
    const row = await db.prepare('SELECT id FROM telegram_notifications WHERE order_id=? AND event=?').bind(refId, event).first<{id:number}>();
    if (row) await deliverTelegramNotification(row.id);
  } catch { /* Notificação não pode interromper a ação do usuário. */ }
}
async function recordTelegramNotification(userId:number, orderId:string, event:string, totalCents:number, fallbackItems?:Array<{title:string;quantity:number}>, paymentMethod?:string) {
  try {
    const db = database();
    const customer = await db.prepare('SELECT name,whatsapp FROM users WHERE id=?').bind(userId).first<{name:string;whatsapp:string|null}>();
    if (!customer) return;
    const savedItems = await db.prepare('SELECT title,quantity FROM order_items WHERE order_id=?').bind(orderId).all<{title:string;quantity:number}>();
    const details = {customer_name:customer.name,customer_whatsapp:customer.whatsapp||'',items:savedItems.results.length?savedItems.results:(fallbackItems||[]),total_cents:totalCents,payment_method:paymentMethod||''};
    await db.prepare('INSERT OR IGNORE INTO telegram_notifications(order_id,event,details_json,created_at) VALUES(?,?,?,?)').bind(orderId,event,JSON.stringify(details),now()).run();
    const row = await db.prepare('SELECT id FROM telegram_notifications WHERE order_id=? AND event=?').bind(orderId,event).first<{id:number}>();
    if (row) await deliverTelegramNotification(row.id);
  } catch { /* O pedido continua registrado mesmo se o Telegram falhar. */ }
}
async function recordCheckoutAlert(userId: number, orderId: string, reason: string, totalCents: number, fallbackItems?: Array<{title:string;quantity:number}>) {
  try {
    const db = database();
    const existing = await db.prepare('SELECT id FROM checkout_alerts WHERE order_id=? AND reason=?').bind(orderId, reason).first();
    if (existing) return;
    const customer = await db.prepare('SELECT name,email,whatsapp FROM users WHERE id=?').bind(userId).first<{name:string;email:string;whatsapp:string|null}>();
    if (!customer) return;
    const savedItems = await db.prepare('SELECT title,quantity FROM order_items WHERE order_id=?').bind(orderId).all<{title:string;quantity:number}>();
    const items = savedItems.results.length ? savedItems.results : (fallbackItems || []);
    const details = { customer_name:customer.name, customer_email:customer.email, customer_whatsapp:customer.whatsapp || '', items, total_cents:totalCents };
    const inserted = await db.prepare('INSERT INTO checkout_alerts(user_id,order_id,reason,details_json,created_at) VALUES(?,?,?,?,?)').bind(userId, orderId, reason, JSON.stringify(details), now()).run();
    if (!whatsappAlertConfigured()) return;
    const lineItems = items.map(item => `${item.quantity}x ${item.title}`).join(', ');
    const message = `Pedido ${orderId.slice(0,12)} | ${reason} | Cliente: ${customer.name} | WhatsApp: ${customer.whatsapp || 'não cadastrado'} | E-mail: ${customer.email} | Produtos: ${lineItems} | Total: R$ ${(totalCents/100).toFixed(2)}`.slice(0, 1000);
    const response = await fetch(`https://graph.facebook.com/${secret('LUCOF_WHATSAPP_API_VERSION')}/${secret('LUCOF_WHATSAPP_PHONE_ID')}/messages`, {
      method:'POST', signal:AbortSignal.timeout(6000),
      headers:{ Authorization:`Bearer ${secret('LUCOF_WHATSAPP_TOKEN')}`, 'Content-Type':'application/json' },
      body:JSON.stringify({ messaging_product:'whatsapp', to:validWhatsapp(secret('LUCOF_ALERT_WHATSAPP')), type:'template', template:{ name:secret('LUCOF_WHATSAPP_TEMPLATE'), language:{ code:secret('LUCOF_WHATSAPP_TEMPLATE_LANGUAGE') || 'pt_BR' }, components:[{ type:'body', parameters:[{ type:'text', text:message }] }] } })
    });
    await db.prepare('UPDATE checkout_alerts SET delivery_status=?,sent_at=? WHERE id=?').bind(response.ok ? 'accepted' : 'failed', response.ok ? now() : null, inserted.meta.last_row_id).run();
  } catch { /* Checkout and webhook responses must not depend on alert delivery. */ }
}
async function handle(req: Request, parts: string[]) {
  const path = '/' + parts.join('/');
  const method = req.method;
  const db = database();
  if (method === 'GET' && path === '/me') { const u = await session(req); return json(200, { user: u ? publicUser(u) : null, csrf: u?.csrf || null }); }
  if (method === 'GET' && path === '/catalog') {
    const { products: liveProducts, kits: liveKits, flat } = await getDynamicCatalog(db, false);
    return json(200, { products: liveProducts, kits: liveKits, flat });
  }
  if (method === 'GET' && parts[0] === 'media' && parts[1] && parts.length === 2) {
    const mediaId = decodeURIComponent(parts[1]);
    if (!/^img-[a-f0-9]{16,40}\.(jpg|png|webp)$/.test(mediaId)) return error(404, 'Imagem não encontrada.');
    await ensureStoreTables(db);
    const row = await db.prepare('SELECT content_type,data_base64 FROM store_media WHERE id=?').bind(mediaId).first<{ content_type: string; data_base64: string }>();
    if (!row) return error(404, 'Imagem não encontrada.');
    const bin = atob(row.data_base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': row.content_type,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  if (method === 'GET' && path === '/reviews') {
    await ensureReviewMediaColumn(db);
    const rows = await db.prepare("SELECT customer_reviews.id,customer_reviews.product_slug,customer_reviews.rating,customer_reviews.comment,customer_reviews.media_json,customer_reviews.created_at,users.name FROM customer_reviews JOIN users ON users.id=customer_reviews.user_id WHERE customer_reviews.status='aprovado' ORDER BY customer_reviews.created_at DESC,customer_reviews.id DESC LIMIT 60").all();
    return json(200, {
      media_upload_available: Boolean(reviewMediaBucket()),
      reviews: rows.results.map(row => ({
        id: row.id,
        product_slug: row.product_slug,
        rating: row.rating,
        comment: row.comment,
        created_at: row.created_at,
        product_title: reviewProducts.get(String(row.product_slug)) || 'Produto Lucof',
        name: String(row.name).trim().split(/\s+/)[0],
        media: reviewMediaView(row.media_json),
      })),
    });
  }
  if (method === 'GET' && parts[0] === 'reviews' && parts[1] === 'media' && parts[2] && parts.length === 3) {
    const mediaKey = decodeURIComponent(parts[2]);
    if (!/^rev-[a-f0-9]{16,40}\.(jpg|png|webp|mp4|webm|mov)$/.test(mediaKey)) return error(404, 'Mídia não encontrada.');
    const bucket = reviewMediaBucket();
    if (!bucket) return error(404, 'Armazenamento de mídia ainda não configurado.');
    await ensureReviewMediaColumn(db);
    const row = await db.prepare('SELECT status,media_json FROM customer_reviews WHERE media_json LIKE ? LIMIT 5').bind(`%${mediaKey}%`).all<{ status: string; media_json: string | null }>();
    const match = row.results.find(r => parseReviewMedia(r.media_json).some(m => m.key === mediaKey));
    if (!match) return error(404, 'Mídia não encontrada.');
    const mediaMeta = parseReviewMedia(match.media_json).find(m => m.key === mediaKey)!;
    if (match.status !== 'aprovado') {
      const u = await session(req);
      if (!activeAdmin(u)) return error(404, 'Mídia não encontrada.');
    }
    const rangeHeader = req.headers.get('range');
    const rangeMatch = rangeHeader?.match(/^bytes=(\d+)-(\d*)$/);
    if (rangeMatch) {
      const head = await bucket.head(mediaKey);
      if (!head) return error(404, 'Arquivo não encontrado.');
      const total = head.size;
      const start = Number(rangeMatch[1]);
      const requestedEnd = rangeMatch[2] ? Number(rangeMatch[2]) : total - 1;
      if (start >= total || requestedEnd < start) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
      }
      const end = Math.min(requestedEnd, total - 1);
      const length = end - start + 1;
      const obj = await bucket.get(mediaKey, { range: { offset: start, length } });
      if (!obj || !obj.body) return error(404, 'Arquivo não encontrado.');
      return new Response(obj.body, {
        status: 206,
        headers: {
          'Content-Type': mediaMeta.content_type,
          'Content-Length': String(length),
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': match.status === 'aprovado' ? 'public, max-age=86400' : 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': 'inline',
        },
      });
    }
    const obj = await bucket.get(mediaKey);
    if (!obj || !obj.body) return error(404, 'Arquivo não encontrado.');
    return new Response(obj.body, {
      status: 200,
      headers: {
        'Content-Type': mediaMeta.content_type,
        'Content-Length': String(obj.size),
        'Accept-Ranges': 'bytes',
        'Cache-Control': match.status === 'aprovado' ? 'public, max-age=86400' : 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    });
  }
  if (method === 'GET' && path === '/bootstrap/identity') return json(200, { id: req.headers.get('oai-authenticated-user-id') || null });
  if (method === 'GET' && path === '/bootstrap/status') { const count = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='administrador' AND email NOT LIKE '%@lucof-test.invalid'").first<{ n: number }>(); const owner = secret('LUCOF_OWNER_SITE_USER_ID'); return json(200, { available: !!owner && req.headers.get('oai-authenticated-user-id') === owner && (count?.n || 0) === 0, owner_authenticated:!!owner && req.headers.get('oai-authenticated-user-id') === owner, requires_owner_signin: !req.headers.get('oai-authenticated-user-id') && (count?.n || 0) === 0 }); }
  if (method === 'GET' && path === '/addresses') {
    const u = await session(req); if (!u) return error(401, 'Entre na sua conta.', { login_required: true });
    if (u.approval_status !== 'aprovado') return error(403, 'Seu cadastro aguarda análise do administrador.');
    const rows = await db.prepare('SELECT * FROM addresses WHERE user_id=? ORDER BY id DESC').bind(u.id).all(); return json(200, { addresses: rows.results });
  }
  if (method === 'GET' && path === '/admin/payment-status') { const u = await session(req); return activeAdmin(u) ? json(200, paymentConfig()) : error(403, 'Acesso restrito a administradores.'); }
  if (method === 'GET' && path === '/admin/checkout-alerts') {
    const u = await session(req); if (!activeAdmin(u)) return error(403, 'Acesso restrito a administradores.');
    const alerts = await db.prepare('SELECT id,order_id,reason,details_json,delivery_status,created_at FROM checkout_alerts ORDER BY created_at DESC,id DESC LIMIT 100').all();
    return json(200, { alerts:alerts.results.map(row => ({ ...row, details:JSON.parse(String(row.details_json)), details_json:undefined })), whatsapp_configured:whatsappAlertConfigured() });
  }
  if (method === 'GET' && path === '/admin/telegram-notifications') {
    const u = await session(req); if (!activeAdmin(u)) return error(403,'Acesso restrito a administradores.');
    const rows = await db.prepare('SELECT id,order_id,event,details_json,delivery_status,created_at,sent_at FROM telegram_notifications ORDER BY created_at DESC,id DESC LIMIT 100').all();
    const settings = await db.prepare('SELECT bot_username,chat_id,pairing_expires_at FROM telegram_settings WHERE id=1').first<{bot_username:string;chat_id:string|null;pairing_expires_at:number|null}>();
    return json(200,{configured:await telegramConfigured(),setup_ready:!!telegramEncryptionKey(),bot_username:settings?.bot_username||null,paired:!!settings?.chat_id,pairing_pending:!!settings?.pairing_expires_at&&settings.pairing_expires_at>now(),notifications:rows.results.map(row=>({...row,details:JSON.parse(String(row.details_json)),details_json:undefined}))});
  }
  if (method === 'GET' && path === '/payment-status') return json(200, { available: Object.values(paymentConfig()).every(Boolean) });
  if (method === 'GET' && path === '/admin/summary') {
    const u = await session(req); if (!activeAdmin(u)) return error(403, 'Acesso restrito a administradores.');
    const counts = await db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN approval_status='pendente' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN (role='revendedor_base' OR role='revendedor') AND approval_status='aprovado' THEN 1 ELSE 0 END) AS base, SUM(CASE WHEN role='revendedor_premium' AND approval_status='aprovado' THEN 1 ELSE 0 END) AS premium, SUM(CASE WHEN role='administrador' AND approval_status='aprovado' THEN 1 ELSE 0 END) AS admins FROM users WHERE approval_status!='removido'").first<Dict>();
    const orderStats = await db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status IN ('pago','em_separacao','enviado','entregue') THEN 1 ELSE 0 END) AS paid, SUM(CASE WHEN status='aguardando_pagamento' THEN 1 ELSE 0 END) AS pending, COALESCE(SUM(CASE WHEN status IN ('pago','em_separacao','enviado','entregue') THEN total_cents ELSE 0 END),0) AS revenue_cents FROM orders").first<Dict>();
    const reviewStats = await db.prepare("SELECT COUNT(*) AS pending FROM customer_reviews WHERE status='pendente'").first<{ pending: number }>();
    const recentRows = await db.prepare('SELECT orders.*,users.name AS customer_name,users.email AS customer_email,users.whatsapp AS customer_whatsapp,fulfillment.carrier,fulfillment.tracking_number FROM orders JOIN users ON users.id=orders.user_id LEFT JOIN fulfillment ON fulfillment.order_id=orders.id ORDER BY orders.created_at DESC LIMIT 6').all<Order>();
    const dyn = await getDynamicCatalog(db, false);
    return json(200, {
      users: counts || {},
      orders: Number(orderStats?.total || 0),
      orders_paid: Number(orderStats?.paid || 0),
      orders_pending: Number(orderStats?.pending || 0),
      revenue_cents: Number(orderStats?.revenue_cents || 0),
      pending_reviews: Number(reviewStats?.pending || 0),
      active_products: dyn.products.length,
      active_kits: dyn.kits.length,
      recent_orders: await Promise.all(recentRows.results.map(orderView)),
    });
  }
  if (method === 'GET' && path === '/admin/products') {
    const u = await session(req); if (!activeAdmin(u)) return error(403, 'Acesso restrito a administradores.');
    const dyn = await getDynamicCatalog(db, true);
    return json(200, { products: dyn.products, kits: dyn.kits });
  }
  if (method === 'GET' && path === '/admin/users') { const u = await session(req); if (!activeAdmin(u)) return error(403, 'Acesso restrito a administradores.'); const rows = await db.prepare('SELECT id,name,email,role,requested_role,approval_status,created_at,reviewed_at,removed_at FROM users ORDER BY CASE WHEN approval_status=\'removido\' THEN 1 ELSE 0 END,created_at DESC,id DESC LIMIT 500').all(); return json(200, { users: rows.results, current_user_id:u!.id }); }
  if (method === 'GET' && path === '/admin/requests') { const u = await session(req); if (!activeAdmin(u)) return error(403, 'Acesso restrito a administradores.'); const rows = await db.prepare("SELECT id,name,email,requested_role,created_at FROM users WHERE approval_status='pendente' ORDER BY created_at,id").all(); return json(200, { requests: rows.results }); }
  if (method === 'GET' && path === '/admin/reviews') {
    const u = await session(req); if (!activeAdmin(u)) return error(403, 'Acesso restrito a administradores.');
    await ensureReviewMediaColumn(db);
    const rows = await db.prepare('SELECT customer_reviews.*,users.name,users.email FROM customer_reviews JOIN users ON users.id=customer_reviews.user_id ORDER BY CASE WHEN customer_reviews.status=\'pendente\' THEN 0 ELSE 1 END,customer_reviews.created_at DESC LIMIT 200').all();
    return json(200, { reviews:rows.results.map(row => ({...row,product_title:reviewProducts.get(String(row.product_slug)) || 'Produto Lucof',media:reviewMediaView(row.media_json)})) });
  }
  if (method === 'GET' && path === '/admin/orders') { const u = await session(req); if (!activeAdmin(u)) return error(403, 'Acesso restrito a administradores.'); const rows = await db.prepare('SELECT orders.*,users.name AS customer_name,users.email AS customer_email,users.whatsapp AS customer_whatsapp,fulfillment.invoice_number,fulfillment.invoice_key,fulfillment.carrier,fulfillment.tracking_number FROM orders JOIN users ON users.id=orders.user_id LEFT JOIN fulfillment ON fulfillment.order_id=orders.id ORDER BY orders.created_at DESC LIMIT 200').all<Order>(); return json(200, { orders: await Promise.all(rows.results.map(orderView)) }); }
  if (method === 'GET' && path === '/admin/fulfillment') {
    const u = await session(req); if (!activeAdmin(u)) return error(403, 'Acesso restrito a administradores.');
    await ensureStoreTables(db);
    const rows = await db.prepare("SELECT orders.*,users.name AS customer_name,users.email AS customer_email,users.whatsapp AS customer_whatsapp,fulfillment.invoice_number,fulfillment.invoice_key,fulfillment.carrier,fulfillment.tracking_number,fulfillment.updated_at AS fulfillment_updated_at FROM orders JOIN users ON users.id=orders.user_id LEFT JOIN fulfillment ON fulfillment.order_id=orders.id WHERE orders.status IN ('pago','em_separacao','saiu_para_entrega','enviado','entregue') ORDER BY orders.created_at DESC LIMIT 200").all<Order>();
    const shipRows = await db.prepare('SELECT * FROM melhor_envio_shipments').all<MelhorEnvioShipmentRow>();
    const shipMap = new Map(shipRows.results.map(s => [s.order_id, s]));
    const meCfg = await getMelhorEnvioConfig(db);
    const enriched = await Promise.all(rows.results.map(async r => ({ ...(await orderView(r)), me_shipment: shipMap.get(r.id) || null })));
    return json(200, { orders: enriched, melhor_envio_configured: meCfg.configured && !!meCfg.sender.cep });
  }
  if (method === 'GET' && path === '/admin/melhor-envio/settings') {
    const u = await session(req); if (!activeAdmin(u)) return error(403, 'Acesso restrito a administradores.');
    const cfg = await getMelhorEnvioConfig(db);
    let balance: number | null = null;
    if (cfg.configured) {
      try {
        const b = await meApi(cfg, '/me/balance') as { balance?: number };
        if (typeof b?.balance === 'number') balance = b.balance;
      } catch {}
    }
    return json(200, { configured: cfg.configured, sandbox: cfg.sandbox, sender: cfg.sender, account_label: cfg.account_label, balance });
  }
  if (method === 'GET' && path === '/orders') {
    const u = await session(req); if (!u) return error(401, 'Entre na sua conta.');
    const rows = await db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 50').bind(u.id).all<Order>();
    return json(200, { orders: await Promise.all(rows.results.map(orderView)) });
  }
  if (method === 'GET' && path.startsWith('/orders/')) { const u = await session(req); if (!u) return error(401, 'Entre na sua conta.'); let row = await db.prepare('SELECT * FROM orders WHERE id=?').bind(parts[1]).first<Order>(); if (!row || (row.user_id !== u.id && u.role !== 'administrador')) return error(404, 'Pedido não encontrado.'); if (row.mp_order_id && row.status !== 'pago') { try { await syncOrder(row.mp_order_id, row.id); row = await db.prepare('SELECT * FROM orders WHERE id=?').bind(row.id).first<Order>(); } catch {} } return json(200, { order: await orderView(row!) }); }
  if (method === 'GET' && path === '/revendedor/area') { const u = await session(req); return u?.approval_status === 'aprovado' && ['revendedor','revendedor_base','revendedor_premium','administrador'].includes(u.role) ? json(200, { message: 'Área de revendedores da Lucof.', category:u.role }) : error(403, 'Acesso restrito a revendedores.'); }
  if (method === 'POST' && path === '/webhooks/mercadopago') return paymentWebhook(req);
  if (method === 'GET') return error(404, 'Rota não encontrada.');
  if (!sameOrigin(req)) return error(403, 'Origem não permitida.');
  if (method === 'POST' && path === '/reviews') {
    const u = await session(req); if (!u || !requireCsrf(req,u)) return error(403, 'Entre na sua conta para avaliar.');
    if (u.approval_status !== 'aprovado') return error(403, 'Seu cadastro aguarda aprovação.');
    const contentType = req.headers.get('content-type') || '';
    let slug = '', comment = '', rating = 0;
    const imageFiles: File[] = [];
    const videoFiles: File[] = [];
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      slug = String(form.get('product_slug') || '');
      comment = String(form.get('comment') || '').trim();
      rating = Number(form.get('rating'));
      for (const entry of form.getAll('images')) {
        if (entry instanceof File && entry.size > 0) imageFiles.push(entry);
      }
      for (const entry of form.getAll('video')) {
        if (entry instanceof File && entry.size > 0) videoFiles.push(entry);
      }
    } else {
      const data = await body(req);
      slug = String(data.product_slug || '');
      comment = String(data.comment || '').trim();
      rating = Number(data.rating);
    }
    if (!reviewProducts.has(slug) || !Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length < 15 || comment.length > 1200) {
      return error(400, 'Escolha o produto, a nota e escreva de 15 a 1.200 caracteres.');
    }
    if (imageFiles.length > REVIEW_MAX_IMAGES) return error(400, `Envie no máximo ${REVIEW_MAX_IMAGES} imagens por avaliação.`);
    if (videoFiles.length > 1) return error(400, 'Envie no máximo 1 vídeo por avaliação.');
    const recent = await db.prepare('SELECT COUNT(*) AS total FROM customer_reviews WHERE user_id=? AND created_at>?').bind(u.id,now()-86400).first<{total:number}>();
    if ((recent?.total || 0) >= 3) return error(429, 'Você já enviou três avaliações hoje. Tente novamente amanhã.');
    await ensureReviewMediaColumn(db);
    const hasMedia = imageFiles.length > 0 || videoFiles.length > 0;
    const uploaded: ReviewMediaItem[] = [];
    if (hasMedia) {
      const bucket = reviewMediaBucket();
      if (!bucket) {
        return error(503, 'O envio de fotos e vídeos está sendo ativado na loja. Você pode enviar sua avaliação em texto agora ou tentar com mídia em breve.', { media_unavailable: true });
      }
      const prepared: Array<{ key: string; kind: 'image' | 'video'; contentType: string; bytes: Uint8Array }> = [];
      for (const file of imageFiles) {
        const ext = REVIEW_IMAGE_TYPES[file.type];
        if (!ext) return error(400, 'Formato de imagem não suportado. Use JPG, PNG ou WebP.');
        if (file.size > REVIEW_MAX_IMAGE_BYTES) return error(400, 'Cada imagem deve ter no máximo 5 MB.');
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!verifyMagicBytes(bytes, file.type)) return error(400, 'Arquivo de imagem inválido.');
        prepared.push({ key: `rev-${hex(random(12))}.${ext}`, kind: 'image', contentType: file.type, bytes });
      }
      for (const file of videoFiles) {
        const ext = REVIEW_VIDEO_TYPES[file.type];
        if (!ext) return error(400, 'Formato de vídeo não suportado. Use MP4, WebM ou MOV.');
        if (file.size > REVIEW_MAX_VIDEO_BYTES) return error(400, 'O vídeo deve ter no máximo 25 MB.');
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!verifyMagicBytes(bytes, file.type)) return error(400, 'Arquivo de vídeo inválido.');
        prepared.push({ key: `rev-${hex(random(12))}.${ext}`, kind: 'video', contentType: file.type, bytes });
      }
      try {
        for (const item of prepared) {
          await bucket.put(item.key, item.bytes, { httpMetadata: { contentType: item.contentType } });
          uploaded.push({ key: item.key, kind: item.kind, content_type: item.contentType, size: item.bytes.byteLength });
        }
      } catch {
        for (const done of uploaded) { try { await bucket.delete(done.key); } catch {} }
        return error(502, 'Não foi possível salvar os arquivos enviados. Tente novamente.');
      }
    }
    const mediaJson = uploaded.length ? JSON.stringify(uploaded) : null;
    const revInserted = await db.prepare('INSERT INTO customer_reviews(user_id,product_slug,rating,comment,media_json,status,created_at) VALUES(?,?,?,?,?,?,?)').bind(u.id,slug,rating,comment,mediaJson,'pendente',now()).run();
    const prodTitle = reviewProducts.get(slug) || slug;
    const mediaNote = uploaded.length ? `\nMídias anexadas: ${uploaded.length}` : '';
    await recordTelegramEvent(
      `review-${revInserted.meta.last_row_id}`,
      'nova_avaliacao',
      u.name,
      u.whatsapp || '',
      `Lucof | Nova avaliação aguardando aprovação\nProduto: ${prodTitle}\nNota: ${'★'.repeat(rating)} (${rating}/5)\nCliente: ${u.name} (${u.email})\nComentário: "${comment.slice(0, 400)}"${mediaNote}`
    );
    return json(201, { message:'Avaliação recebida. Ela ficará visível após análise da equipe.' });
  }
  if (method === 'PATCH' && path === '/admin/reviews') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req,u)) return error(403,'Acesso restrito a administradores.');
    const data = await body(req), id = Number(data.id), decision = String(data.decision || '');
    if (!Number.isSafeInteger(id) || id < 1 || !['aprovado','recusado'].includes(decision)) return error(400,'Avaliação ou decisão inválida.');
    const result = await db.prepare("UPDATE customer_reviews SET status=?,reviewed_at=?,reviewed_by=? WHERE id=? AND status='pendente'").bind(decision,now(),u!.id,id).run();
    if (!result.meta.changes) return error(404,'Avaliação pendente não encontrada.');
    return json(200,{ status:decision });
  }
  if (method === 'PATCH' && path === '/admin/orders/status') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const data = await body(req), orderId = String(data.order_id || ''), nextStatus = String(data.status || '');
    const allowedStatuses = new Set(['aguardando_pagamento', 'pago', 'em_separacao', 'saiu_para_entrega', 'enviado', 'entregue', 'cancelado']);
    if (!/^[0-9a-f]{32}$/.test(orderId) || !allowedStatuses.has(nextStatus)) return error(400, 'Pedido ou status inválido.');
    const row = await db.prepare('SELECT id FROM orders WHERE id=?').bind(orderId).first<{ id: string }>();
    if (!row) return error(404, 'Pedido não encontrado.');
    const stmts = [
      db.prepare('UPDATE orders SET status=?,updated_at=? WHERE id=?').bind(nextStatus, now(), orderId),
    ];
    if (data.carrier !== undefined || data.tracking_number !== undefined) {
      const carrier = String(data.carrier || '').trim().slice(0, 80);
      const tracking = String(data.tracking_number || '').trim().slice(0, 80);
      stmts.push(
        db.prepare('INSERT INTO fulfillment(order_id,carrier,tracking_number,updated_by,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET carrier=COALESCE(NULLIF(excluded.carrier,\'\'),fulfillment.carrier),tracking_number=COALESCE(NULLIF(excluded.tracking_number,\'\'),fulfillment.tracking_number),updated_by=excluded.updated_by,updated_at=excluded.updated_at').bind(orderId, carrier || null, tracking || null, u!.id, now())
      );
    }
    await db.batch(stmts);
    return json(200, { ok: true, status: nextStatus });
  }
  if (method === 'DELETE' && parts[0] === 'admin' && parts[1] === 'orders' && parts[2] && parts.length === 3) {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const orderId = parts[2];
    if (!/^[0-9a-f]{32}$/.test(orderId)) return error(400, 'Pedido inválido.');
    await db.batch([
      db.prepare('DELETE FROM fulfillment WHERE order_id=?').bind(orderId),
      db.prepare('DELETE FROM order_items WHERE order_id=?').bind(orderId),
      db.prepare('DELETE FROM checkout_alerts WHERE order_id=?').bind(orderId),
      db.prepare('DELETE FROM telegram_notifications WHERE order_id=?').bind(orderId),
      db.prepare('DELETE FROM orders WHERE id=?').bind(orderId),
    ]);
    return json(200, { ok: true });
  }
  if (method === 'POST' && path === '/admin/media') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const ct = req.headers.get('content-type') || '';
    if (!ct.includes('multipart/form-data')) return error(400, 'Envie a imagem como arquivo.');
    const form = await req.formData();
    const file = form.get('image');
    if (!(file instanceof File) || file.size <= 0) return error(400, 'Selecione uma imagem.');
    const ext = REVIEW_IMAGE_TYPES[file.type];
    if (!ext) return error(400, 'Formato não suportado. Use JPG, PNG ou WebP.');
    if (file.size > 1.5 * 1024 * 1024) return error(400, 'A imagem deve ter no máximo 1,5 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!verifyMagicBytes(bytes, file.type)) return error(400, 'Arquivo de imagem inválido.');
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const dataBase64 = btoa(bin);
    const id = `img-${hex(random(12))}.${ext}`;
    await ensureStoreTables(db);
    await db.prepare('INSERT INTO store_media(id,content_type,data_base64,created_at) VALUES(?,?,?,?)').bind(id, file.type, dataBase64, now()).run();
    return json(201, { url: `/api/media/${id}`, id });
  }
  if (method === 'POST' && path === '/admin/products') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const data = await body(req);
    const title = String(data.title || '').trim();
    const category = String(data.category || 'Vitaminas e minerais').trim();
    const brand = String(data.brand || 'Lucof').trim();
    const kind = category === 'Kits' || data.kind === 'kit' ? 'kit' : 'product';
    const priceCents = Math.round(Number(data.unit_price_cents || 0));
    const origCents = Math.round(Number(data.original_unit_price_cents || 0)) || Math.round(priceCents * (4.5 / 3.5));
    const description = String(data.description || '').trim();
    const image = String(data.image || '/assets/lucof-logo-anexo.png').trim();
    if (title.length < 2 || title.length > 140) return error(400, 'Informe o nome do produto (2 a 140 caracteres).');
    if (!Number.isFinite(priceCents) || priceCents < 100 || priceCents > 10000000) return error(400, 'Informe um preço válido (mínimo R$ 1,00).');
    if (!/^(\/|https?:\/\/)/.test(image)) return error(400, 'URL de imagem inválida.');
    await ensureStoreTables(db);
    let slug = slugifyProduct(String(data.slug || title));
    if (kind === 'kit' && !slug.startsWith('kit-')) slug = `kit-${slug}`;
    const existingDyn = await getDynamicCatalog(db, true);
    const taken = new Set([...existingDyn.products.map(p => p.slug), ...existingDyn.kits.map(k => k.slug)]);
    if (taken.has(slug)) slug = `${slug}-${hex(random(2))}`;
    const benefits = Array.isArray(data.benefits) ? data.benefits.map(x => String(x).trim()).filter(Boolean).slice(0, 10) : [];
    const specs = (data.specifications && typeof data.specifications === 'object') ? data.specifications as Record<string, unknown> : {};
    const tiers = buildTiersForPrice(priceCents, origCents, kind === 'kit');
    const record: FullProduct = {
      slug,
      title,
      category: kind === 'kit' ? 'Kits' : category,
      brand,
      image,
      description: description || `${title} — suplemento oficial ${brand}.`,
      benefits,
      specifications: {
        line: brand,
        package_content: String(specs.package_content || '').trim() || undefined,
        portion: String(specs.portion || '').trim() || undefined,
        suggested_use: String(specs.suggested_use || '').trim() || undefined,
      },
      tiers,
      gallery: [image],
      ...(kind === 'kit' ? { price_cents: tiers[0].total_cents, original_price_cents: tiers[0].original_total_cents, items: Array.isArray(data.items) ? data.items as Array<{ slug?: string; title: string; quantity: number }> : [{ title, quantity: 1 }] } : {}),
    };
    const active = data.active === false ? 0 : 1;
    await db.prepare('INSERT INTO store_products(slug,kind,active,deleted,data_json,updated_at) VALUES(?,?,?,0,?,?)').bind(slug, kind, active, JSON.stringify(record), now()).run();
    return json(201, { ok: true, product: record });
  }
  if (method === 'PATCH' && parts[0] === 'admin' && parts[1] === 'products' && parts[2] && parts.length === 3) {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const slug = decodeURIComponent(parts[2]);
    const data = await body(req);
    const dyn = await getDynamicCatalog(db, true);
    const existing = [...dyn.products, ...dyn.kits].find(item => item.slug === slug);
    if (!existing) return error(404, 'Produto não encontrado.');
    const isKit = existing.category === 'Kits' || slug.startsWith('kit-');
    const title = data.title !== undefined ? String(data.title).trim() : existing.title;
    if (title.length < 2 || title.length > 140) return error(400, 'Nome do produto inválido.');
    const category = isKit ? 'Kits' : (data.category !== undefined ? String(data.category).trim() : existing.category);
    const brand = data.brand !== undefined ? String(data.brand).trim() : (existing.brand || 'Lucof');
    const description = data.description !== undefined ? String(data.description).trim() : (existing.description || '');
    const image = data.image !== undefined ? String(data.image).trim() : existing.image;
    if (!/^(\/|https?:\/\/)/.test(image)) return error(400, 'URL de imagem inválida.');
    const curPrice = existing.tiers?.[0]?.total_cents ?? existing.price_cents ?? 0;
    const curOrig = existing.tiers?.[0]?.original_total_cents ?? existing.original_price_cents ?? curPrice;
    const priceCents = data.unit_price_cents !== undefined ? Math.round(Number(data.unit_price_cents)) : curPrice;
    const origCents = data.original_unit_price_cents !== undefined ? Math.round(Number(data.original_unit_price_cents)) : curOrig;
    if (!Number.isFinite(priceCents) || priceCents < 100 || priceCents > 10000000) return error(400, 'Preço inválido.');
    const tiers = (data.unit_price_cents !== undefined || data.original_unit_price_cents !== undefined)
      ? buildTiersForPrice(priceCents, origCents, isKit)
      : existing.tiers;
    const benefits = Array.isArray(data.benefits) ? data.benefits.map(x => String(x).trim()).filter(Boolean).slice(0, 10) : existing.benefits;
    const specs = (data.specifications && typeof data.specifications === 'object')
      ? { ...(existing.specifications || {}), ...(data.specifications as Record<string, unknown>) }
      : existing.specifications;
    const gallery = image !== existing.image
      ? [image, ...(existing.gallery || []).filter(g => g !== existing.image && g !== image)]
      : existing.gallery;
    const nextRecord: FullProduct = {
      ...existing,
      title,
      category,
      brand,
      description,
      image,
      benefits,
      specifications: specs,
      tiers,
      gallery,
      ...(isKit ? { price_cents: tiers[0].total_cents, original_price_cents: tiers[0].original_total_cents } : {}),
    };
    delete (nextRecord as unknown as Record<string, unknown>)._meta;
    const active = data.active !== undefined ? (data.active ? 1 : 0) : (existing._meta?.active === false ? 0 : 1);
    const deleted = data.deleted !== undefined ? (data.deleted ? 1 : 0) : (existing._meta?.deleted ? 1 : 0);
    await ensureStoreTables(db);
    await db.prepare('INSERT INTO store_products(slug,kind,active,deleted,data_json,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET kind=excluded.kind,active=excluded.active,deleted=excluded.deleted,data_json=excluded.data_json,updated_at=excluded.updated_at')
      .bind(slug, isKit ? 'kit' : 'product', active, deleted, JSON.stringify(nextRecord), now()).run();
    return json(200, { ok: true, product: nextRecord });
  }
  if (method === 'DELETE' && parts[0] === 'admin' && parts[1] === 'products' && parts[2] && parts.length === 3) {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const slug = decodeURIComponent(parts[2]);
    await ensureStoreTables(db);
    if (baseSlugSet.has(slug)) {
      const base = [...baseRegularProducts, ...baseKits].find(item => item.slug === slug)!;
      const isKit = base.category === 'Kits' || slug.startsWith('kit-');
      await db.prepare('INSERT INTO store_products(slug,kind,active,deleted,data_json,updated_at) VALUES(?,?,0,1,?,?) ON CONFLICT(slug) DO UPDATE SET active=0,deleted=1,updated_at=excluded.updated_at')
        .bind(slug, isKit ? 'kit' : 'product', JSON.stringify(base), now()).run();
    } else {
      await db.prepare('DELETE FROM store_products WHERE slug=?').bind(slug).run();
    }
    return json(200, { ok: true });
  }
  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'products' && parts[2] && parts[3] === 'restore' && parts.length === 4) {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const slug = decodeURIComponent(parts[2]);
    await ensureStoreTables(db);
    if (baseSlugSet.has(slug)) {
      await db.prepare('DELETE FROM store_products WHERE slug=?').bind(slug).run();
      return json(200, { ok: true, restored: true });
    }
    await db.prepare('UPDATE store_products SET active=1,deleted=0,updated_at=? WHERE slug=?').bind(now(), slug).run();
    return json(200, { ok: true, restored: true });
  }
  if (method === 'POST' && path === '/admin/melhor-envio/settings') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const data = await body(req);
    const cur = await getMelhorEnvioConfig(db);
    const rawToken = String(data.token || '').trim();
    const sandbox = data.sandbox === true ? 1 : 0;
    const senderIn = (data.sender && typeof data.sender === 'object') ? data.sender as Partial<MelhorEnvioSender> : {};
    const sender: MelhorEnvioSender = {
      name: String(senderIn.name ?? cur.sender.name).trim().slice(0, 100) || 'Lucof Suplementos',
      phone: String(senderIn.phone ?? cur.sender.phone).replace(/\D/g, '').slice(0, 13),
      email: String(senderIn.email ?? cur.sender.email).trim().slice(0, 120),
      document: String(senderIn.document ?? cur.sender.document).replace(/\D/g, '').slice(0, 14),
      cep: String(senderIn.cep ?? cur.sender.cep).replace(/\D/g, '').slice(0, 8),
      street: String(senderIn.street ?? cur.sender.street).trim().slice(0, 120),
      number: String(senderIn.number ?? cur.sender.number).trim().slice(0, 20),
      complement: String(senderIn.complement ?? cur.sender.complement).trim().slice(0, 100),
      neighborhood: String(senderIn.neighborhood ?? cur.sender.neighborhood).trim().slice(0, 100),
      city: String(senderIn.city ?? cur.sender.city).trim().slice(0, 100),
      state: String(senderIn.state ?? cur.sender.state).trim().toUpperCase().slice(0, 2),
    };
    const tokenToTest = rawToken || cur.token;
    let accountLabel = cur.account_label;
    let balance: number | null = null;
    if (tokenToTest) {
      const testCfg = { token: tokenToTest, baseUrl: sandbox ? 'https://sandbox.melhorenvio.com.br/api/v2' : 'https://melhorenvio.com.br/api/v2' };
      try {
        const me = await meApi(testCfg, '/me') as { firstname?: string; lastname?: string; email?: string };
        accountLabel = `${me.firstname || ''} ${me.lastname || ''}`.trim() + (me.email ? ` (${me.email})` : '');
        const b = await meApi(testCfg, '/me/balance') as { balance?: number };
        if (typeof b?.balance === 'number') balance = b.balance;
      } catch (e) {
        return error(400, `Token do Melhor Envio inválido ou sem permissão: ${e instanceof Error ? e.message : 'verifique o token'}`);
      }
    }
    let encCipher: string | null = null, encIv: string | null = null;
    if (rawToken) {
      const enc = await encryptSecretValue(rawToken);
      encCipher = enc.ciphertext;
      encIv = enc.iv;
    } else {
      const existingRow = await db.prepare('SELECT token_ciphertext,token_iv FROM melhor_envio_settings WHERE id=1').first<{ token_ciphertext: string | null; token_iv: string | null }>();
      encCipher = existingRow?.token_ciphertext || null;
      encIv = existingRow?.token_iv || null;
    }
    await db.prepare('INSERT INTO melhor_envio_settings(id,token_ciphertext,token_iv,sandbox,sender_json,account_label,updated_at) VALUES(1,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET token_ciphertext=excluded.token_ciphertext,token_iv=excluded.token_iv,sandbox=excluded.sandbox,sender_json=excluded.sender_json,account_label=excluded.account_label,updated_at=excluded.updated_at')
      .bind(encCipher, encIv, sandbox, JSON.stringify(sender), accountLabel || null, now()).run();
    return json(200, { ok: true, configured: !!tokenToTest, account_label: accountLabel, balance, sender });
  }
  if (method === 'POST' && path === '/admin/melhor-envio/quote') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const cfg = await getMelhorEnvioConfig(db);
    if (!cfg.configured) return error(409, 'Conecte o Token do Melhor Envio na aba Melhor Envio primeiro.');
    if (cfg.sender.cep.length !== 8) return error(409, 'Informe o CEP de origem da Lucof na aba Melhor Envio primeiro.');
    const data = await body(req), orderId = String(data.order_id || '');
    if (!/^[0-9a-f]{32}$/.test(orderId)) return error(400, 'Pedido inválido.');
    const row = await db.prepare('SELECT * FROM orders WHERE id=?').bind(orderId).first<Order>();
    if (!row) return error(404, 'Pedido não encontrado.');
    const addr = JSON.parse(row.address_json) as Record<string, string>;
    const toCep = String(addr.cep || '').replace(/\D/g, '');
    if (toCep.length !== 8) return error(400, 'CEP do destinatário inválido.');
    const weight = Math.max(0.1, Math.min(30, Number(data.weight_kg || 0.3)));
    const width = Math.max(11, Math.min(100, Number(data.width_cm || 16)));
    const height = Math.max(2, Math.min(100, Number(data.height_cm || 11)));
    const length = Math.max(16, Math.min(100, Number(data.length_cm || 16)));
    const quotePayload = {
      from: { postal_code: cfg.sender.cep },
      to: { postal_code: toCep },
      package: { height, width, length, weight },
      options: { insurance_value: Number((row.total_cents / 100).toFixed(2)), receipt: false, own_hand: false },
    };
    const rawQuotes = await meApi(cfg, '/me/shipment/calculate', 'POST', quotePayload) as Array<{ id: number; name: string; price?: string; custom_price?: string; delivery_time?: number; custom_delivery_time?: number; error?: string; company?: { name?: string } }>;
    const quotes = (Array.isArray(rawQuotes) ? rawQuotes : [])
      .filter(q => !q.error && (q.custom_price || q.price))
      .map(q => ({
        service_id: q.id,
        name: `${q.company?.name || ''} ${q.name}`.trim(),
        price_cents: Math.round(Number(q.custom_price || q.price) * 100),
        delivery_days: Number(q.custom_delivery_time || q.delivery_time || 0),
      }))
      .sort((a, b) => a.price_cents - b.price_cents);
    return json(200, { quotes });
  }
  if (method === 'POST' && path === '/admin/melhor-envio/cart') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const cfg = await getMelhorEnvioConfig(db);
    if (!cfg.configured || cfg.sender.cep.length !== 8 || !cfg.sender.street) return error(409, 'Configure o Token e o endereço remetente na aba Melhor Envio primeiro.');
    const data = await body(req), orderId = String(data.order_id || ''), serviceId = Number(data.service_id || 0);
    if (!/^[0-9a-f]{32}$/.test(orderId) || !Number.isInteger(serviceId) || serviceId < 1) return error(400, 'Pedido ou serviço inválido.');
    const row = await db.prepare('SELECT orders.*,users.name AS customer_name,users.email AS customer_email,users.whatsapp AS customer_whatsapp,fulfillment.invoice_key FROM orders JOIN users ON users.id=orders.user_id LEFT JOIN fulfillment ON fulfillment.order_id=orders.id WHERE orders.id=?').bind(orderId).first<Order & { customer_name: string; customer_email: string; customer_whatsapp: string | null; invoice_key: string | null }>();
    if (!row) return error(404, 'Pedido não encontrado.');
    const orderItems = (await db.prepare('SELECT title,quantity,unit_price_cents FROM order_items WHERE order_id=?').bind(orderId).all<{ title: string; quantity: number; unit_price_cents: number }>()).results;
    const addr = JSON.parse(row.address_json) as Record<string, string>;
    const weight = Math.max(0.1, Math.min(30, Number(data.weight_kg || 0.3)));
    const width = Math.max(11, Math.min(100, Number(data.width_cm || 16)));
    const height = Math.max(2, Math.min(100, Number(data.height_cm || 11)));
    const length = Math.max(16, Math.min(100, Number(data.length_cm || 16)));
    const toDoc = String(addr.tax_number || '').replace(/\D/g, '');
    const isCnpjFrom = cfg.sender.document.length === 14;
    const isCnpjTo = toDoc.length === 14;
    const cartPayload = {
      service: serviceId,
      from: {
        name: cfg.sender.name,
        phone: cfg.sender.phone,
        email: cfg.sender.email,
        ...(isCnpjFrom ? { company_document: cfg.sender.document } : { document: cfg.sender.document }),
        address: cfg.sender.street,
        number: cfg.sender.number || 'S/N',
        complement: cfg.sender.complement || '',
        district: cfg.sender.neighborhood,
        city: cfg.sender.city,
        state_abbr: cfg.sender.state,
        country_id: 'BR',
        postal_code: cfg.sender.cep,
      },
      to: {
        name: addr.recipient || row.customer_name,
        phone: String(row.customer_whatsapp || '').replace(/\D/g, '').replace(/^55/, ''),
        email: row.customer_email,
        ...(isCnpjTo ? { company_document: toDoc } : { document: toDoc }),
        address: addr.street || '',
        number: addr.number || 'S/N',
        complement: addr.complement || '',
        district: addr.neighborhood || '',
        city: addr.city || '',
        state_abbr: (addr.state || '').toUpperCase().slice(0, 2),
        country_id: 'BR',
        postal_code: String(addr.cep || '').replace(/\D/g, ''),
      },
      products: orderItems.map(it => ({
        name: it.title.slice(0, 100),
        quantity: it.quantity,
        unitary_value: Number((it.unit_price_cents / 100).toFixed(2)),
      })),
      volumes: [{ height, width, length, weight }],
      options: {
        insurance_value: Number((row.total_cents / 100).toFixed(2)),
        receipt: false,
        own_hand: false,
        reverse: false,
        non_commercial: !row.invoice_key,
        ...(row.invoice_key ? { invoice: { key: row.invoice_key } } : {}),
        platform: 'Lucof Suplementos',
        tags: [{ tag: `Pedido #${orderId.slice(0, 10)}` }],
      },
    };
    const created = await meApi(cfg, '/me/cart', 'POST', cartPayload) as { id?: string; price?: number };
    if (!created?.id) return error(502, 'O Melhor Envio não retornou o ID do frete.');
    const priceCents = Math.round(Number(created.price || (Number(data.price_cents || 0) / 100)) * 100);
    const serviceName = String(data.service_name || `Serviço #${serviceId}`).slice(0, 80);
    await db.prepare('INSERT INTO melhor_envio_shipments(order_id,me_cart_id,service_id,service_name,price_cents,status,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET me_cart_id=excluded.me_cart_id,service_id=excluded.service_id,service_name=excluded.service_name,price_cents=excluded.price_cents,status=\'cart\',updated_at=excluded.updated_at')
      .bind(orderId, created.id, serviceId, serviceName, priceCents, 'cart', now()).run();
    return json(201, { ok: true, me_cart_id: created.id, price_cents: priceCents, service_name: serviceName });
  }
  if (method === 'POST' && path === '/admin/melhor-envio/checkout') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const cfg = await getMelhorEnvioConfig(db);
    if (!cfg.configured) return error(409, 'Melhor Envio não conectado.');
    const data = await body(req), orderId = String(data.order_id || '');
    const ship = await db.prepare('SELECT * FROM melhor_envio_shipments WHERE order_id=?').bind(orderId).first<MelhorEnvioShipmentRow>();
    if (!ship?.me_cart_id) return error(404, 'Envie o pedido para o carrinho do Melhor Envio primeiro.');
    await meApi(cfg, '/me/shipment/checkout', 'POST', { orders: [ship.me_cart_id] });
    try { await meApi(cfg, '/me/shipment/generate', 'POST', { orders: [ship.me_cart_id] }); } catch {}
    let printUrl = '';
    try {
      const p = await meApi(cfg, '/me/shipment/print', 'POST', { mode: 'public', orders: [ship.me_cart_id] }) as { url?: string };
      printUrl = String(p?.url || '');
    } catch {}
    let tracking = '';
    try {
      const info = await meApi(cfg, `/me/orders/${encodeURIComponent(ship.me_cart_id)}`) as { tracking?: string; self_tracking?: string };
      tracking = String(info?.tracking || info?.self_tracking || '');
    } catch {}
    const carrierName = ship.service_name || 'Melhor Envio';
    await db.batch([
      db.prepare('UPDATE melhor_envio_shipments SET status=\'generated\',tracking=?,print_url=?,updated_at=? WHERE order_id=?').bind(tracking || null, printUrl || null, now(), orderId),
      db.prepare('INSERT INTO fulfillment(order_id,carrier,tracking_number,updated_by,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET carrier=excluded.carrier,tracking_number=COALESCE(NULLIF(excluded.tracking_number,\'\'),fulfillment.tracking_number),updated_by=excluded.updated_by,updated_at=excluded.updated_at').bind(orderId, carrierName, tracking || null, u!.id, now()),
      db.prepare("UPDATE orders SET status='enviado',updated_at=? WHERE id=?").bind(now(), orderId),
    ]);
    return json(200, { ok: true, tracking, print_url: printUrl, carrier: carrierName });
  }
  if (method === 'POST' && path === '/admin/melhor-envio/print') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const cfg = await getMelhorEnvioConfig(db);
    if (!cfg.configured) return error(409, 'Melhor Envio não conectado.');
    const data = await body(req), orderId = String(data.order_id || '');
    const ship = await db.prepare('SELECT * FROM melhor_envio_shipments WHERE order_id=?').bind(orderId).first<MelhorEnvioShipmentRow>();
    if (!ship?.me_cart_id) return error(404, 'Etiqueta do Melhor Envio não encontrada para este pedido.');
    const p = await meApi(cfg, '/me/shipment/print', 'POST', { mode: 'public', orders: [ship.me_cart_id] }) as { url?: string };
    const url = String(p?.url || ship.print_url || '');
    if (!url) return error(502, 'PDF da etiqueta ainda não disponível.');
    await db.prepare('UPDATE melhor_envio_shipments SET print_url=?,updated_at=? WHERE order_id=?').bind(url, now(), orderId).run();
    return json(200, { ok: true, url });
  }
  if (method === 'PATCH' && path === '/admin/fulfillment') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req,u)) return error(403,'Acesso restrito a administradores.');
    const data = await body(req), orderId = String(data.order_id||'');
    if (!/^[0-9a-f]{32}$/.test(orderId)) return error(400,'Pedido inválido.');
    const row = await db.prepare('SELECT * FROM orders WHERE id=?').bind(orderId).first<Order>();
    if (!row) return error(404,'Pedido não encontrado.');
    const allowedFulfillStatuses = new Set(['pago', 'em_separacao', 'saiu_para_entrega', 'enviado', 'entregue']);
    if (!allowedFulfillStatuses.has(row.status)) return error(409,'Somente pedidos com pagamento confirmado podem entrar na expedição.');
    const invoiceNumber = String(data.invoice_number||'').trim(), invoiceKey = String(data.invoice_key||'').replace(/\s/g,''), carrier = String(data.carrier||'').trim(), trackingNumber = String(data.tracking_number||'').trim();
    if ((invoiceNumber || invoiceKey) && (!/^\d{1,9}$/.test(invoiceNumber) || !/^\d{44}$/.test(invoiceKey))) return error(400,'Informe número da NF-e e chave de acesso de 44 dígitos, ou deixe ambos vazios.');
    if (invoiceKey && (invoiceKey.slice(6,20)!=='63160079000138' || invoiceKey.slice(20,22)!=='55' || Number(invoiceKey.slice(25,34))!==Number(invoiceNumber))) return error(400,'A chave deve ser de uma NF-e modelo 55, do CNPJ 63.160.079/0001-38, e corresponder ao número informado.');
    if (carrier.length>80 || trackingNumber.length>80 || (trackingNumber && !carrier)) return error(400,'Confira transportadora e rastreio.');
    const snapshot = JSON.parse(row.address_json) as Dict;
    if (data.tax_number !== undefined) {
      const taxNumber = validTaxNumber(data.tax_number);
      if (!taxNumber) return error(400,'Informe um CPF ou CNPJ válido.');
      snapshot.tax_number = taxNumber;
    }
    await db.batch([
      db.prepare('UPDATE orders SET address_json=?,updated_at=? WHERE id=?').bind(JSON.stringify(snapshot),now(),orderId),
      db.prepare('INSERT INTO fulfillment(order_id,invoice_number,invoice_key,carrier,tracking_number,updated_by,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET invoice_number=excluded.invoice_number,invoice_key=excluded.invoice_key,carrier=excluded.carrier,tracking_number=excluded.tracking_number,updated_by=excluded.updated_by,updated_at=excluded.updated_at').bind(orderId,invoiceNumber||null,invoiceKey||null,carrier||null,trackingNumber||null,u!.id,now()),
    ]);
    return json(200,{ok:true,invoice_recorded:!!invoiceKey,tracking_recorded:!!trackingNumber});
  }
  if (method === 'POST' && path === '/admin/telegram/setup') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req,u)) return error(403,'Acesso restrito a administradores.');
    if (!telegramEncryptionKey()) return error(503,'A proteção do bot ainda não está configurada.');
    const botToken = String((await body(req)).bot_token||'').trim();
    if (!/^\d+:[A-Za-z0-9_-]{25,100}$/.test(botToken)) return error(400,'Token do bot inválido.');
    try {
      const result = await fetch(`https://api.telegram.org/bot${botToken}/getMe`,{signal:AbortSignal.timeout(7000)});
      const data = await result.json() as {ok?:boolean;result?:{username?:string}};
      if (!result.ok || !data.ok || data.result?.username?.toLowerCase()!=='chatcrdev_bot') return error(400,'O token não pertence ao @chatCRdev_bot.');
      const webhook = await fetch(`https://api.telegram.org/bot${botToken}/getWebhookInfo`,{signal:AbortSignal.timeout(7000)});
      const webhookData = await webhook.json() as {ok?:boolean;result?:{url?:string}};
      if (!webhook.ok || !webhookData.ok) return error(502,'Não foi possível verificar o bot.');
      if (webhookData.result?.url) return error(409,'Este bot já usa um webhook. Desative-o no serviço atual antes de vincular a loja.');
      const encrypted = await encryptTelegramToken(botToken), pairingCode='LUCOF'+token(12);
      await db.prepare('INSERT INTO telegram_settings(id,bot_username,token_ciphertext,token_iv,chat_id,pairing_hash,pairing_expires_at) VALUES(1,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET bot_username=excluded.bot_username,token_ciphertext=excluded.token_ciphertext,token_iv=excluded.token_iv,chat_id=NULL,pairing_hash=excluded.pairing_hash,pairing_expires_at=excluded.pairing_expires_at').bind(data.result.username,encrypted.ciphertext,encrypted.iv,null,await sha256(pairingCode),now()+1200).run();
      return json(200,{bot_username:data.result.username,start_url:`https://t.me/${data.result.username}?start=${pairingCode}`,expires_in_seconds:1200});
    } catch { return error(502,'Não foi possível conectar ao Telegram. Tente novamente.'); }
  }
  if (method === 'POST' && path === '/admin/telegram/confirm') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req,u)) return error(403,'Acesso restrito a administradores.');
    const settings = await db.prepare('SELECT * FROM telegram_settings WHERE id=1').first<TelegramSettings>();
    if (!settings?.pairing_hash || !settings.pairing_expires_at || settings.pairing_expires_at<now()) return error(409,'O link expirou. Inicie uma nova vinculação.');
    const botToken = await decryptTelegramToken(settings); if (!botToken) return error(503,'Não foi possível abrir a credencial protegida do bot.');
    try {
      const response = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates`,{method:'POST',signal:AbortSignal.timeout(7000),headers:{'Content-Type':'application/json'},body:JSON.stringify({limit:100,timeout:0})});
      const data = await response.json() as {ok?:boolean;result?:Array<{message?:{text?:string;chat?:{id?:number;type?:string}}}>};
      if (!response.ok || !data.ok) return error(502,'Não foi possível ler a conversa do bot. Confira se ele usa outro serviço.');
      let chatId='';
      for (const update of data.result||[]) {
        const message=update.message,code=message?.text?.match(/^\/start(?:@\w+)?\s+(LUCOF[A-Za-z0-9_-]+)$/)?.[1];
        if (code && message?.chat?.type==='private' && await sha256(code)===settings.pairing_hash) {chatId=String(message.chat.id);break;}
      }
      if (!/^-?\d+$/.test(chatId)) return error(409,'Abra o link de vinculação na sua conta do Telegram e toque em Iniciar.');
      const test = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`,{method:'POST',signal:AbortSignal.timeout(7000),headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chatId,text:'Lucof: alertas de pedidos conectados. Você receberá aqui as tentativas e confirmações de pagamento.'})});
      const testData = await test.json() as {ok?:boolean};
      if (!test.ok || !testData.ok) return error(502,'O bot encontrou o chat, mas não conseguiu enviar o teste.');
      await db.prepare('UPDATE telegram_settings SET chat_id=?,pairing_hash=NULL,pairing_expires_at=NULL WHERE id=1').bind(chatId).run();
      return json(200,{configured:true});
    } catch { return error(502,'Não foi possível concluir a vinculação. Tente novamente.'); }
  }
  if (method === 'POST' && path === '/admin/telegram/retry') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req,u)) return error(403,'Acesso restrito a administradores.');
    if (!(await telegramConfigured())) return error(409,'Conecte o bot do Telegram antes de reenviar.');
    const rows = await db.prepare("SELECT id FROM telegram_notifications WHERE delivery_status IN ('pending','failed') ORDER BY created_at,id LIMIT 20").all<{id:number}>();
    for (const row of rows.results) await deliverTelegramNotification(row.id);
    return json(200,{processed:rows.results.length});
  }
  if (method === 'POST' && path === '/admin/telegram/test') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req,u)) return error(403,'Acesso restrito a administradores.');
    const credentials = await telegramCredentials(); if (!credentials) return error(409,'Conecte o bot do Telegram antes de testar.');
    try {
      const response = await fetch(`https://api.telegram.org/bot${credentials.botToken}/sendMessage`, {
        method:'POST',signal:AbortSignal.timeout(7000),headers:{'Content-Type':'application/json'},
        body:JSON.stringify({chat_id:credentials.chatId,text:'Teste de notificação da loja Lucof. O bot de vendas está conectado; este aviso não representa uma compra.'})
      });
      const result = await response.json() as {ok?:boolean};
      return response.ok && result.ok ? json(200,{sent:true}) : error(502,'O Telegram não aceitou a mensagem de teste.');
    } catch { return error(502,'Não foi possível enviar a mensagem de teste.'); }
  }
  if (method === 'POST' && path === '/logout') { const u = await session(req); if (!requireCsrf(req, u)) return error(403, 'Sessão inválida.'); await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256(getCookie(req))).run(); const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : ''; return json(200, { ok: true }, `${cookieName}=; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=0`); }
  if (method === 'PATCH' && path === '/me/whatsapp') {
    const u = await session(req); if (!requireCsrf(req,u)) return error(403,'Sessão inválida.');
    const whatsapp = validWhatsapp((await body(req)).whatsapp);
    if (!whatsapp) return error(400,'Informe um WhatsApp brasileiro válido com DDD.');
    await db.prepare('UPDATE users SET whatsapp=? WHERE id=?').bind(whatsapp,u!.id).run();
    return json(200,{whatsapp});
  }
  if (method === 'PATCH' && path === '/me/password') {
    const u = await session(req); if (!requireCsrf(req,u)) return error(403,'Sessão inválida.');
    const b = await body(req), currentPassword = b.current_password, newPassword = b.new_password;
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
      return error(400, 'A nova senha deve ter de 8 a 128 caracteres.');
    }
    const row = await db.prepare('SELECT password_hash FROM users WHERE id=?').bind(u!.id).first<{ password_hash: string }>();
    if (!row || !(await verifyPassword(currentPassword, row.password_hash))) return error(401, 'Senha atual incorreta.');
    await db.prepare('UPDATE users SET password_hash=? WHERE id=?').bind(await passwordHash(newPassword), u!.id).run();
    const currentHash = await sha256(getCookie(req));
    await db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash!=?').bind(u!.id, currentHash).run();
    return json(200, { ok: true, message: 'Senha atualizada com sucesso.' });
  }
  if (method === 'POST' && path === '/admin/users/reset-password') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const b = await body(req), userId = Number(b.user_id);
    if (!Number.isSafeInteger(userId) || userId < 1) return error(400, 'Usuário inválido.');
    if (userId === u!.id) return error(409, 'Use "Alterar minha senha" na sua conta para trocar sua própria senha.');
    const target = await db.prepare('SELECT id,name,email FROM users WHERE id=?').bind(userId).first<{ id: number; name: string; email: string }>();
    if (!target) return error(404, 'Usuário não encontrado.');
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const bytes = random(10);
    const temporaryPassword = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
    await db.prepare('UPDATE users SET password_hash=? WHERE id=?').bind(await passwordHash(temporaryPassword), userId).run();
    await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(userId).run();
    return json(200, { ok: true, temporary_password: temporaryPassword, email: target.email });
  }
  if (method === 'POST' && path === '/register') {
    const b = await body(req), name = String(b.name || '').trim(), email = String(b.email || '').trim().toLowerCase(), password = b.password, whatsapp = validWhatsapp(b.whatsapp);
    const accountType = String(b.account_type || 'cliente');
    if (!['cliente','revendedor'].includes(accountType)) return error(400, 'Tipo de cadastro inválido.');
    if (name.length < 2 || name.length > 100 || !validEmail(email)) return error(400, 'Nome ou e-mail inválido.');
    if (!whatsapp) return error(400, 'Informe um WhatsApp brasileiro válido com DDD.');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) return error(400, 'A senha deve ter de 8 a 128 caracteres.');
    const requestedRole = accountType === 'cliente' ? null : accountType;
    const approvalStatus = requestedRole ? 'pendente' : 'aprovado';
    try {
      const result = await db.prepare('INSERT INTO users(name,email,whatsapp,password_hash,role,requested_role,approval_status,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(name, email, whatsapp, await passwordHash(password), 'cliente', requestedRole, approvalStatus, now()).run();
      const newId = Number(result.meta.last_row_id);
      const tipoLabel = requestedRole === 'revendedor' ? 'Revendedor (aguardando aprovação)' : 'Cliente';
      await recordTelegramEvent(
        `user-${newId}`,
        'novo_usuario',
        name,
        whatsapp,
        `Lucof | Novo cadastro na loja\nNome: ${name}\nE-mail: ${email}\nWhatsApp: ${whatsapp}\nTipo: ${tipoLabel}`
      );
      return createSession({ id: newId, name, email, whatsapp, role: 'cliente', requested_role:requestedRole, approval_status:approvalStatus, csrf: '' }, req, 201);
    }
    catch { return error(409, 'Este e-mail já possui cadastro.'); }
  }
  if (method === 'POST' && path === '/login') {
    const b = await body(req), email = String(b.email || '').trim().toLowerCase(), password = b.password;
    if (typeof password !== 'string' || password.length > 128) return error(400, 'Dados inválidos.');
    const emailHash = await sha256(email);
    const attempt = await db.prepare('SELECT count,reset_at FROM login_attempts WHERE email_hash=?').bind(emailHash).first<{count:number;reset_at:number}>();
    if (attempt && attempt.reset_at > now() && attempt.count >= 8) return error(429, 'Muitas tentativas. Aguarde 15 minutos.');
    const u = await db.prepare('SELECT id,name,email,whatsapp,role,requested_role,approval_status,password_hash FROM users WHERE email=?').bind(email).first<User & { password_hash: string }>();
    if (!u || !(await verifyPassword(password, u.password_hash))) {
      const count = attempt && attempt.reset_at > now() ? attempt.count + 1 : 1;
      await db.prepare('INSERT INTO login_attempts(email_hash,count,reset_at) VALUES(?,?,?) ON CONFLICT(email_hash) DO UPDATE SET count=excluded.count,reset_at=excluded.reset_at').bind(emailHash, count, now() + 900).run();
      return error(401, 'E-mail ou senha incorretos.');
    }
    if (u.approval_status === 'removido') return error(403, 'Esta conta foi removida. Entre em contato com o administrador.');
    await db.prepare('DELETE FROM login_attempts WHERE email_hash=?').bind(emailHash).run();
    return createSession(u, req);
  }
  if (method === 'POST' && path === '/bootstrap/admin') {
    const owner = secret('LUCOF_OWNER_SITE_USER_ID');
    if (!owner || req.headers.get('oai-authenticated-user-id') !== owner) return error(403, 'Configuração restrita ao proprietário.');
    const count = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='administrador' AND email NOT LIKE '%@lucof-test.invalid'").first<{ n: number }>();
    if (count?.n) return error(409, 'O primeiro administrador já foi criado.');
    const b = await body(req), name = String(b.name || '').trim(), email = String(b.email || '').trim().toLowerCase(), password = b.password;
    if (name.length < 2 || name.length > 100 || !validEmail(email) || typeof password !== 'string' || password.length < 12 || password.length > 128) return error(400, 'Informe nome, e-mail válido e senha com 12 a 128 caracteres.');
    try { const result = await db.prepare('INSERT INTO users(name,email,password_hash,role,requested_role,approval_status,created_at) VALUES(?,?,?,?,?,?,?)').bind(name, email, await passwordHash(password), 'administrador', null, 'aprovado', now()).run(); return createSession({ id: Number(result.meta.last_row_id), name, email, whatsapp:null, role: 'administrador', requested_role:null, approval_status:'aprovado', csrf: '' }, req, 201); }
    catch { return error(409, 'Este e-mail já possui cadastro.'); }
  }
  if (method === 'POST' && path === '/bootstrap/test-users') {
    const owner = secret('LUCOF_OWNER_SITE_USER_ID');
    if (!owner || req.headers.get('oai-authenticated-user-id') !== owner) return error(403, 'Configuração restrita ao proprietário.');
    const b = await body(req), index = Number(b.index);
    if (!Number.isInteger(index) || index < 0 || index > 3) return error(400, 'Conta de teste inválida.');
    const accounts = [
      {name:'Cliente Teste',email:'cliente@lucof-test.invalid',role:'cliente'},
      {name:'Revendedor Base Teste',email:'base@lucof-test.invalid',role:'revendedor_base'},
      {name:'Revendedor Premium Teste',email:'premium@lucof-test.invalid',role:'revendedor_premium'},
      {name:'Administrador Teste',email:'admin@lucof-test.invalid',role:'administrador'},
    ];
    const account = accounts[index], password = token(24);
    let hash: string;
    try { hash = await passwordHash(password); } catch { return error(500, 'Falha ao gerar a senha de teste.'); }
    let existing: {id:number} | null;
    try { existing = await db.prepare('SELECT id FROM users WHERE email=?').bind(account.email).first<{id:number}>(); } catch { return error(500, 'Falha ao consultar a conta de teste.'); }
    if (existing) {
      try { await db.prepare("UPDATE users SET password_hash=?,role=?,approval_status='aprovado',requested_role=NULL WHERE id=?").bind(hash,account.role,existing.id).run(); } catch { return error(500, 'Falha ao atualizar a conta de teste.'); }
      try { await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(existing.id).run(); } catch { return error(500, 'Falha ao encerrar a sessão anterior.'); }
    } else {
      try { await db.prepare("INSERT INTO users(name,email,password_hash,role,requested_role,approval_status,created_at) VALUES(?,?,?,?,NULL,'aprovado',?)").bind(account.name,account.email,hash,account.role,now()).run(); } catch { return error(500, 'Falha ao salvar a conta de teste.'); }
    }
    return json(201,{account:{...account,password}});
  }
  if (method === 'PATCH' && path === '/admin/users/role') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const b = await body(req), userId = Number(b.user_id), role = String(b.role || '');
    if (!Number.isSafeInteger(userId) || !roles.has(role)) return error(400, 'Categoria inválida.');
    const target = await db.prepare('SELECT id,role,approval_status FROM users WHERE id=?').bind(userId).first<{id:number;role:string;approval_status:string}>(); if (!target) return error(404, 'Usuário não encontrado.');
    if (target.approval_status !== 'aprovado') return error(409, 'Analise a solicitação antes de alterar a categoria.');
    const result = await db.prepare("UPDATE users SET role=?,requested_role=NULL,reviewed_by=?,reviewed_at=? WHERE id=? AND approval_status='aprovado' AND (role!='administrador' OR ?='administrador' OR (SELECT COUNT(*) FROM users WHERE role='administrador' AND approval_status='aprovado')>1)").bind(role, u!.id, now(), userId, role).run();
    if (!result.meta.changes) return error(409, 'É preciso manter ao menos um administrador.');
    await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(userId).run(); return json(200, { ok: true });
  }
  if (method === 'PATCH' && path === '/admin/users/remove') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const b = await body(req), userId = Number(b.user_id);
    if (!Number.isSafeInteger(userId) || userId < 1) return error(400, 'Usuário inválido.');
    if (userId === u!.id) return error(409, 'Você não pode remover a própria conta.');
    const result = await db.prepare("UPDATE users SET previous_approval_status=approval_status,approval_status='removido',removed_at=?,removed_by=? WHERE id=? AND approval_status IN ('aprovado','recusado') AND (role!='administrador' OR (SELECT COUNT(*) FROM users WHERE role='administrador' AND approval_status='aprovado')>1)").bind(now(),u!.id,userId).run();
    if (!result.meta.changes) return error(409, 'A conta não pode ser removida ou é o último administrador.');
    await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(userId).run();
    return json(200, {ok:true,approval_status:'removido'});
  }
  if (method === 'PATCH' && path === '/admin/users/restore') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const b = await body(req), userId = Number(b.user_id);
    if (!Number.isSafeInteger(userId) || userId < 1) return error(400, 'Usuário inválido.');
    const target = await db.prepare("SELECT previous_approval_status FROM users WHERE id=? AND approval_status='removido'").bind(userId).first<{previous_approval_status:string|null}>();
    if (!target) return error(409, 'Esta conta não está removida.');
    const restoredStatus = target.previous_approval_status === 'recusado' ? 'recusado' : 'aprovado';
    const result = await db.prepare("UPDATE users SET approval_status=?,previous_approval_status=NULL,removed_at=NULL,removed_by=NULL WHERE id=? AND approval_status='removido'").bind(restoredStatus,userId).run();
    if (!result.meta.changes) return error(409, 'Esta conta não está removida.');
    return json(200, {ok:true,approval_status:restoredStatus});
  }
  if (method === 'PATCH' && path === '/admin/users/review') {
    const u = await session(req); if (!activeAdmin(u) || !requireCsrf(req, u)) return error(403, 'Acesso restrito a administradores.');
    const b = await body(req), userId = Number(b.user_id), decision = String(b.decision || ''), role = String(b.role || '');
    if (!Number.isSafeInteger(userId) || !['aprovar','recusar'].includes(decision)) return error(400, 'Decisão inválida.');
    const target = await db.prepare('SELECT id,requested_role,approval_status FROM users WHERE id=?').bind(userId).first<{id:number;requested_role:string|null;approval_status:string}>();
    if (!target) return error(404, 'Usuário não encontrado.');
    if (target.approval_status !== 'pendente' || !target.requested_role) return error(409, 'Esta solicitação já foi analisada.');
    if (decision === 'aprovar' && !(target.requested_role === 'revendedor' ? ['revendedor_base','revendedor_premium'].includes(role) : target.requested_role === 'administrador' && role === 'administrador')) return error(400, 'Categoria incompatível com a solicitação.');
    const newRole = decision === 'aprovar' ? role : 'cliente', newStatus = decision === 'aprovar' ? 'aprovado' : 'recusado';
    const result = await db.prepare("UPDATE users SET role=?,approval_status=?,reviewed_at=?,reviewed_by=? WHERE id=? AND approval_status='pendente'").bind(newRole, newStatus, now(), u!.id, userId).run();
    if (!result.meta.changes) return error(409, 'Esta solicitação já foi analisada.');
    await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(userId).run();
    return json(200, { ok:true, role:newRole, approval_status:newStatus });
  }
  if (method === 'POST' && path === '/addresses') {
    const u = await session(req); if (!u) return error(401, 'Entre na sua conta.', { login_required: true }); if (!requireCsrf(req, u)) return error(403, 'Sessão inválida.');
    if (u.approval_status !== 'aprovado') return error(403, 'Seu cadastro aguarda análise do administrador.');
    const a = await addressData(await body(req));
    const result = await db.prepare('INSERT INTO addresses(user_id,recipient,cep,street,number,complement,neighborhood,city,state,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(u.id, a.recipient, a.cep, a.street, a.number, a.complement, a.neighborhood, a.city, a.state, now()).run();
    return json(201, { id: result.meta.last_row_id, address: a });
  }
  if (method === 'DELETE' && parts[0] === 'addresses' && parts[1] && parts.length === 2) {
    const u = await session(req); if (!u) return error(401, 'Entre na sua conta.', { login_required: true }); if (!requireCsrf(req, u)) return error(403, 'Sessão inválida.');
    const addressId = Number(parts[1]);
    if (!Number.isSafeInteger(addressId) || addressId < 1) return error(400, 'Endereço inválido.');
    const result = await db.prepare('DELETE FROM addresses WHERE id=? AND user_id=?').bind(addressId, u.id).run();
    if (!result.meta.changes) return error(404, 'Endereço não encontrado.');
    return json(200, { ok: true });
  }
  if (method === 'POST' && path === '/checkout') {
    const u = await session(req); if (!u) return error(401, 'Entre na sua conta para finalizar a compra.', { login_required: true }); if (!requireCsrf(req, u)) return error(403, 'Sessão inválida.');
    if (u.approval_status !== 'aprovado') return error(403, 'Seu cadastro aguarda análise do administrador.');
    if (!u.whatsapp) return error(409, 'Cadastre seu WhatsApp em Minha conta antes de finalizar a compra.', { whatsapp_required:true });
    const b = await body(req), addressId = Number(b.address_id);
    const taxNumber = validTaxNumber(b.tax_number);
    if (!taxNumber) return error(400, 'Informe um CPF ou CNPJ válido para a nota fiscal.');
    if (!Number.isSafeInteger(addressId)) return error(400, 'Selecione um endereço cadastrado.');
    const address = await db.prepare('SELECT * FROM addresses WHERE id=? AND user_id=?').bind(addressId, u.id).first<Dict>(); if (!address) return error(400, 'Selecione um endereço cadastrado.');
    const cart = b.cart; if (!cart || typeof cart !== 'object' || Array.isArray(cart)) return error(400, 'Carrinho inválido.');
    const entries = Object.entries(cart as Record<string, unknown>); if (entries.length < 1 || entries.length > 50) return error(400, 'Carrinho inválido.');
    const { flatMap: liveProducts } = await getDynamicCatalog(db, false);
    const rawItems = [] as Array<CheckoutItem & { loose_eligible: boolean }>;
    for (const [sku, qty] of entries) { const p = liveProducts.get(sku); if (!p || !Number.isInteger(qty) || Number(qty) < 1 || Number(qty) > 99) return error(400, 'Quantidade inválida.'); const orderTitle=p.items?.length?`${p.title} (${p.items.map(item=>`${item.quantity}× ${item.title}`).join('; ')})`:p.title; const looseEligible = p.pack_units === 1 && !p.slug.startsWith('kit-'); rawItems.push({ sku, title:p.title, order_title:orderTitle, quantity:Number(qty), unit_price_cents:p.price_cents, loose_eligible: looseEligible }); }
    const { items, subtotal } = applyProgressivePricing(rawItems);
    const id = crypto.randomUUID().replace(/-/g, ''), timestamp = now();
    const snapshot = { ...Object.fromEntries(['recipient','cep','street','number','complement','neighborhood','city','state'].map(k => [k,address[k]])), tax_number:taxNumber };
    const paymentReady = Object.values(paymentConfig()).every(Boolean) && items.every(i => liveProducts.get(i.sku)?.approved_for_sale === true);
    if (!paymentReady) { await recordCheckoutAlert(u.id, id, 'Pagamento indisponível na loja', subtotal, items); await recordTelegramNotification(u.id,id,'pagamento_indisponivel',subtotal,items); return error(503, 'Pagamento temporariamente indisponível. Tente novamente em breve.'); }
    await db.batch([db.prepare('INSERT INTO orders(id,user_id,address_json,subtotal_cents,shipping_cents,total_cents,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(id, u.id, JSON.stringify(snapshot), subtotal, 0, subtotal, 'aguardando_pagamento', timestamp, timestamp), ...items.map(i => db.prepare('INSERT INTO order_items(order_id,sku,title,quantity,unit_price_cents) VALUES(?,?,?,?,?)').bind(id, i.sku, i.order_title, i.quantity, i.unit_price_cents))]);
    const base = secret('LUCOF_PUBLIC_BASE_URL').replace(/\/$/, '');
    const mpOrder = { type:'online', processing_mode:'manual', total_amount:(subtotal/100).toFixed(2), external_reference:id, items:items.map(i => ({ title:i.title, quantity:i.quantity, unit_price:(i.unit_price_cents/100).toFixed(2), external_code:i.sku })), payer:{ email:u.email }, config:{ online:{ success_url:`${base}/pedido/index.html?id=${id}`, pending_url:`${base}/pedido/index.html?id=${id}`, failure_url:`${base}/pedido/index.html?id=${id}`, auto_return:'approved' } } };
    try {
      const idempotencyKey = `${id.slice(0,8)}-${id.slice(8,12)}-${id.slice(12,16)}-${id.slice(16,20)}-${id.slice(20)}`;
      const mp = await fetch('https://api.mercadopago.com/v1/orders', { method:'POST', headers:{ Authorization:`Bearer ${secret('MERCADO_PAGO_ACCESS_TOKEN')}`, 'Content-Type':'application/json', 'X-Idempotency-Key':idempotencyKey }, body:JSON.stringify(mpOrder) });
      if (!mp.ok) throw Error('Mercado Pago indisponível.');
      const result = await mp.json() as Dict;
      const checkoutUrl = new URL(String(result.checkout_url || ''));
      if (checkoutUrl.protocol !== 'https:' || !['www.mercadopago.com.br','www.mercadopago.com'].includes(checkoutUrl.hostname) || !/^ORD[A-Z0-9]{10,60}$/i.test(String(result.id || ''))) throw Error('Resposta incompleta.');
      await db.prepare('UPDATE orders SET mp_order_id=?,updated_at=? WHERE id=?').bind(String(result.id), now(), id).run();
      await recordTelegramNotification(u.id,id,'pedido_iniciado',subtotal,items);
      return json(201, { order_id:id, status:'aguardando_pagamento', checkout_url:checkoutUrl.toString() });
    } catch {
      await db.prepare("UPDATE orders SET status='erro_pagamento',updated_at=? WHERE id=?").bind(now(), id).run();
      await recordCheckoutAlert(u.id, id, 'Falha ao iniciar o Mercado Pago', subtotal);
      await recordTelegramNotification(u.id,id,'falha_checkout',subtotal,items);
      return json(502, { order_id:id, error:'Pedido salvo, mas o Mercado Pago não iniciou o pagamento.' });
    }
  }
  return error(404, 'Rota não encontrada.');
}
type Context = { params: Promise<{ path: string[] }> };
async function route(req: Request, context: Context) {
  try { return await handle(req, (await context.params).path); }
  catch (err) { if (err instanceof SyntaxError) return error(400, 'Dados inválidos.'); if (err instanceof Error && /Dados|endereço|JSON|extensos/.test(err.message)) return error(400, err.message); return error(500, 'Não foi possível concluir a solicitação.'); }
}
export { route as GET, route as POST, route as PATCH, route as DELETE };
