import bcrypt from 'bcryptjs';
import type { Prisma, PrismaClient } from '../lib/generated/prisma/client';

export interface SeedOptions {
  adminPhone: string;
  adminPassword: string;
}

export async function seedDatabase(prisma: PrismaClient, opts: SeedOptions): Promise<void> {
  // 1. KioskSettings (Single row id = 1)
  const existingSettings = await prisma.kioskSettings.findUnique({
    where: { id: 1 },
  });

  if (!existingSettings) {
    await prisma.kioskSettings.create({
      data: {
        id: 1,
        is_open: false,
        closes_at: null,
        max_open_orders: 2,
      },
    });
  }

  // 2. Admin User
  const existingAdmin = await prisma.users.findUnique({
    where: { phone: opts.adminPhone },
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(opts.adminPassword, 10);
    await prisma.users.create({
      data: {
        phone: opts.adminPhone,
        full_name: 'צוות הקיוסק',
        role: 'ADMIN',
        password_hash: passwordHash,
        is_active: true,
      },
    });
  }

  // The menu belongs to the manager. It is seeded only into an empty database, so running the seed
  // again never brings back an item that was removed. All or nothing, so a failed run can be repeated.
  await prisma.$transaction(
    async (tx) => {
      if ((await tx.categories.count()) === 0) await seedMenu(tx);
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
}

const CATEGORIES = [
  { name: 'מנות עיקריות', sort_order: 1, allows_toppings: true, allows_sauces: true },
  { name: "צ'יפס ותוספות", sort_order: 2, allows_toppings: false, allows_sauces: true },
  { name: 'שתייה', sort_order: 3, allows_toppings: false, allows_sauces: false },
  { name: 'עסקיות', sort_order: 4, allows_toppings: false, allows_sauces: false },
];

const PRODUCTS = [
  { category: 'מנות עיקריות', name: 'המבורגר', price_agorot: 2500, accepts_voucher: true, sort_order: 1 },
  { category: 'מנות עיקריות', name: 'נקניקייה', price_agorot: 1800, accepts_voucher: true, sort_order: 2 },
  { category: "צ'יפס ותוספות", name: "צ'יפס", price_agorot: 1000, sort_order: 1 },
  { category: 'שתייה', name: 'קולה', price_agorot: 700, sort_order: 1 },
  { category: 'שתייה', name: 'קולה זירו', price_agorot: 700, sort_order: 2 },
  { category: 'שתייה', name: 'ספרייט', price_agorot: 700, sort_order: 3 },
];

const TOPPINGS = [
  { kind: 'TOPPING' as const, name: 'חסה', extra_price_agorot: 0, sort_order: 1 },
  { kind: 'TOPPING' as const, name: 'עגבנייה', extra_price_agorot: 0, sort_order: 2 },
  { kind: 'TOPPING' as const, name: 'מלפפון חמוץ', extra_price_agorot: 0, sort_order: 3 },
  { kind: 'TOPPING' as const, name: 'בצל מטוגן', extra_price_agorot: 200, sort_order: 4 },
  { kind: 'SAUCE' as const, name: 'קטשופ', extra_price_agorot: 0, sort_order: 1 },
  { kind: 'SAUCE' as const, name: 'מיונז', extra_price_agorot: 0, sort_order: 2 },
  { kind: 'SAUCE' as const, name: 'חרדל', extra_price_agorot: 0, sort_order: 3 },
  { kind: 'SAUCE' as const, name: "צ'ילי", extra_price_agorot: 0, sort_order: 4 },
];

/** Every combo is a main dish, chips and a drink of the student's choice. */
const COMBOS = [
  { main: 'המבורגר', price_agorot: 3500, sort_order: 1 },
  { main: 'נקניקייה', price_agorot: 2800, sort_order: 2 },
];

async function seedMenu(tx: Prisma.TransactionClient): Promise<void> {
  const categoryIds = new Map<string, number>();
  for (const data of CATEGORIES) {
    categoryIds.set(data.name, (await tx.categories.create({ data })).category_id);
  }

  const productIds = new Map<string, number>();
  for (const { category, ...data } of PRODUCTS) {
    const created = await tx.products.create({
      data: { ...data, category_id: categoryIds.get(category)! },
    });
    productIds.set(data.name, created.product_id);
  }

  const toppingIds: number[] = [];
  const sauceIds: number[] = [];
  for (const data of TOPPINGS) {
    const { topping_id } = await tx.toppings.create({ data });
    (data.kind === 'TOPPING' ? toppingIds : sauceIds).push(topping_id);
  }

  const assign = (product: string, ids: number[]) =>
    ids.map((topping_id) => ({ product_id: productIds.get(product)!, topping_id }));
  await tx.productToppings.createMany({
    data: [
      ...assign('המבורגר', [...toppingIds, ...sauceIds]),
      ...assign('נקניקייה', [...toppingIds, ...sauceIds]),
      ...assign("צ'יפס", sauceIds),
    ],
  });

  for (const { main, ...data } of COMBOS) {
    await tx.products.create({
      data: {
        ...data,
        category_id: categoryIds.get('עסקיות')!,
        name: `עסקית ${main}`,
        description: `${main} + צ'יפס + פחית`,
        product_type: 'COMBO',
        combo_components: {
          create: [
            { sort_order: 1, slot_label: 'מנה עיקרית', fixed_product_id: productIds.get(main)! },
            { sort_order: 2, slot_label: 'תוספת', fixed_product_id: productIds.get("צ'יפס")! },
            { sort_order: 3, slot_label: 'שתייה', choice_category_id: categoryIds.get('שתייה')! },
          ],
        },
      },
    });
  }
}
