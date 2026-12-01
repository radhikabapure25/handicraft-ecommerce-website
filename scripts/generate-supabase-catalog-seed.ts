import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { INITIAL_CATALOG } from '../src/domain/catalog';

const sellerIds: Record<string, string> = {
  'seller-jaipur-atelier': '00000000-0000-4000-8000-000000000101',
  'seller-pune-botanical': '00000000-0000-4000-8000-000000000102',
  'seller-kerala-loom': '00000000-0000-4000-8000-000000000103',
  'seller-bengaluru-kiln': '00000000-0000-4000-8000-000000000104',
  'seller-udaipur-brass': '00000000-0000-4000-8000-000000000105',
};

function text(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function json(value: unknown): string {
  return `${text(JSON.stringify(value))}::jsonb`;
}

const products = INITIAL_CATALOG.map((product) => {
  const sellerId = sellerIds[product.sellerId];
  if (!sellerId) throw new Error(`Missing database seller mapping for ${product.sellerId}.`);
  return `  (${text(product.id)}, '${sellerId}', ${text(product.slug)}, ${text(product.title)}, ${text(product.subtitle)}, ${text(product.description)}, ${text(product.category)}, ${text(product.imageUrl)}, ${json(product.galleryImages ?? [])}, ${text(product.fulfillmentType)}, ${product.craftingLeadDays}, ${product.giftBoxEligible}, ${text(product.giftBoxSizeSlot)}, ${product.isCustomizable}, ${json(product.customizationSchema)}, ${text(product.model3DType)}, ${product.active}, ${product.rating}, ${product.reviewCount})`;
}).join(',\n');

const variants = INITIAL_CATALOG.flatMap((product) =>
  product.variants.map(
    (variant) =>
      `  (${text(product.id)}, ${text(variant.id)}, ${text(variant.label)}, ${variant.priceInr * 100}, ${variant.weightGrams}, ${variant.stockQty})`
  )
).join(',\n');

const sql = `insert into public.products (
  catalog_id, seller_id, slug, title, subtitle, description, category, image_url,
  gallery_images, fulfillment_type, crafting_lead_days, gift_box_eligible,
  gift_box_size_slot, is_customizable, customization_schema, model_3d_type,
  active, rating, review_count
)
values
${products}
on conflict (catalog_id) do update set
  seller_id = excluded.seller_id,
  slug = excluded.slug,
  title = excluded.title,
  subtitle = excluded.subtitle,
  description = excluded.description,
  category = excluded.category,
  image_url = excluded.image_url,
  gallery_images = excluded.gallery_images,
  fulfillment_type = excluded.fulfillment_type,
  crafting_lead_days = excluded.crafting_lead_days,
  gift_box_eligible = excluded.gift_box_eligible,
  gift_box_size_slot = excluded.gift_box_size_slot,
  is_customizable = excluded.is_customizable,
  customization_schema = excluded.customization_schema,
  model_3d_type = excluded.model_3d_type,
  active = excluded.active,
  rating = excluded.rating,
  review_count = excluded.review_count;

insert into public.product_variants (
  product_id, sku, label, price_paise, weight_grams, stock_qty
)
select p.id, seed.sku, seed.label, seed.price_paise, seed.weight_grams, seed.stock_qty
from (values
${variants}
) as seed(catalog_id, sku, label, price_paise, weight_grams, stock_qty)
join public.products p on p.catalog_id = seed.catalog_id
on conflict (sku) do update set
  product_id = excluded.product_id,
  label = excluded.label,
  price_paise = excluded.price_paise,
  weight_grams = excluded.weight_grams,
  stock_qty = excluded.stock_qty,
  active = true;
`;

const outputPath = path.resolve(
  process.argv[2] ?? 'supabase/migrations/20261201110000_seed_curated_catalog.sql'
);
writeFileSync(outputPath, sql, 'utf8');
console.log(`Generated ${INITIAL_CATALOG.length} products in ${outputPath}`);
