import { integer, sqliteTable, text, primaryKey, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  whatsapp: text('whatsapp'),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('cliente'),
  requestedRole: text('requested_role'),
  approvalStatus: text('approval_status').notNull().default('aprovado'),
  reviewedAt: integer('reviewed_at'),
  reviewedBy: integer('reviewed_by'),
  removedAt: integer('removed_at'),
  removedBy: integer('removed_by'),
  previousApprovalStatus: text('previous_approval_status'),
  createdAt: integer('created_at').notNull(),
});
export const sessions = sqliteTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  csrf: text('csrf').notNull(),
  expiresAt: integer('expires_at').notNull(),
}, t => [index('sessions_user').on(t.userId)]);
export const addresses = sqliteTable('addresses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  recipient: text('recipient').notNull(), cep: text('cep').notNull(), street: text('street').notNull(),
  number: text('number').notNull(), complement: text('complement').notNull().default(''),
  neighborhood: text('neighborhood').notNull(), city: text('city').notNull(), state: text('state').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [index('addresses_user').on(t.userId)]);
export const orders = sqliteTable('orders', {
  id: text('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  addressJson: text('address_json').notNull(), subtotalCents: integer('subtotal_cents').notNull(),
  shippingCents: integer('shipping_cents').notNull(), totalCents: integer('total_cents').notNull(),
  status: text('status').notNull(), mpPreferenceId: text('mp_preference_id'), mpOrderId: text('mp_order_id'),
  mpPaymentId: text('mp_payment_id'), paymentMethod: text('payment_method'),
  createdAt: integer('created_at').notNull(), updatedAt: integer('updated_at').notNull(),
}, t => [index('orders_user').on(t.userId), index('orders_created').on(t.createdAt)]);
export const orderItems = sqliteTable('order_items', {
  orderId: text('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  sku: text('sku').notNull(), title: text('title').notNull(),
  quantity: integer('quantity').notNull(), unitPriceCents: integer('unit_price_cents').notNull(),
}, t => [primaryKey({ columns: [t.orderId, t.sku] })]);
export const fulfillment = sqliteTable('fulfillment', {
  orderId: text('order_id').primaryKey().references(() => orders.id, { onDelete: 'cascade' }),
  invoiceNumber: text('invoice_number'),
  invoiceKey: text('invoice_key'),
  carrier: text('carrier'),
  trackingNumber: text('tracking_number'),
  updatedBy: integer('updated_by').references(() => users.id),
  updatedAt: integer('updated_at').notNull(),
});
export const checkoutAlerts = sqliteTable('checkout_alerts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id),
  orderId: text('order_id'),
  reason: text('reason').notNull(),
  detailsJson: text('details_json').notNull(),
  deliveryStatus: text('delivery_status').notNull().default('pending'),
  createdAt: integer('created_at').notNull(),
  sentAt: integer('sent_at'),
}, t => [index('checkout_alerts_created').on(t.createdAt), index('checkout_alerts_order').on(t.orderId)]);
export const telegramNotifications = sqliteTable('telegram_notifications', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  orderId: text('order_id').notNull(),
  event: text('event').notNull(),
  detailsJson: text('details_json').notNull(),
  deliveryStatus: text('delivery_status').notNull().default('pending'),
  createdAt: integer('created_at').notNull(),
  sentAt: integer('sent_at'),
}, t => [uniqueIndex('telegram_notifications_order_event').on(t.orderId, t.event), index('telegram_notifications_created').on(t.createdAt)]);
export const telegramSettings = sqliteTable('telegram_settings', {
  id: integer('id').primaryKey(),
  botUsername: text('bot_username').notNull(),
  tokenCiphertext: text('token_ciphertext').notNull(),
  tokenIv: text('token_iv').notNull(),
  chatId: text('chat_id'),
  pairingHash: text('pairing_hash'),
  pairingExpiresAt: integer('pairing_expires_at'),
});
export const loginAttempts = sqliteTable('login_attempts', {
  emailHash: text('email_hash').primaryKey(),
  count: integer('count').notNull(),
  resetAt: integer('reset_at').notNull(),
});

export const customerReviews = sqliteTable('customer_reviews', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id),
  productSlug: text('product_slug').notNull(),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
  status: text('status').notNull().default('pendente'),
  createdAt: integer('created_at').notNull(),
  reviewedAt: integer('reviewed_at'),
  reviewedBy: integer('reviewed_by').references(() => users.id),
}, t => [index('customer_reviews_status_created').on(t.status, t.createdAt), index('customer_reviews_user_created').on(t.userId, t.createdAt)]);
