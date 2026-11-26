-- Update existing products to match the local catalog with proper prices and SKUs
UPDATE public.products
SET
  name = CASE id
    WHEN 101 THEN 'Tábua retangular grande'
    WHEN 102 THEN 'Garrafa 700 ml'
    WHEN 103 THEN 'Copo 350 ml'
  END,
  description = CASE id
    WHEN 101 THEN 'Tábua de bambu para personalização.'
    WHEN 102 THEN 'Garrafa com tampa e alça para personalização.'
    WHEN 103 THEN 'Copo de 350 ml para personalização.'
  END,
  category = CASE id
    WHEN 101 THEN 'Tábuas'
    WHEN 102 THEN 'Copos e garrafas'
    WHEN 103 THEN 'Copos e garrafas'
  END,
  price = CASE id
    WHEN 101 THEN 45.00
    WHEN 102 THEN 35.00
    WHEN 103 THEN 25.00
  END,
  dimensions = CASE id
    WHEN 101 THEN '44,5 × 29 × 1,5 cm'
    WHEN 102 THEN ''
    WHEN 103 THEN ''
  END,
  capacity = CASE id
    WHEN 101 THEN ''
    WHEN 102 THEN '700 ml'
    WHEN 103 THEN '350 ml'
  END,
  image_note = CASE id
    WHEN 101 THEN 'Foto real enviada pela loja'
    WHEN 102 THEN 'Foto real enviada pela loja'
    WHEN 103 THEN 'Foto aguardando envio'
  END,
  sku = CASE id
    WHEN 101 THEN 'TAB-RET-G'
    WHEN 102 THEN 'GAR-700'
    WHEN 103 THEN 'COP-350'
  END,
  featured = CASE id
    WHEN 101 THEN true
    WHEN 102 THEN true
    WHEN 103 THEN false
  END,
  published = true
WHERE id IN (101, 102, 103);

-- Insert missing products from local catalog
INSERT INTO public.products (id, name, description, category, price, dimensions, capacity, image_note, sku, published, featured)
VALUES
  (104, 'Tábua retangular pequena', 'Tábua retangular para personalização.', 'Tábuas', 35.00, '33,5 × 21,5 × 1,5 cm', '', 'Foto aguardando envio', 'TAB-RET-P', true, false),
  (105, 'Tábua redonda', 'Tábua redonda para personalização.', 'Tábuas', 30.00, '24 × 24 cm', '', 'Foto aguardando envio', 'TAB-RED', true, false),
  (106, 'Faca e garfo de churrasco Caerus', 'Conjunto de faca e garfo de churrasco Caerus.', 'Churrasco', 25.00, '', '', 'Foto aguardando envio', 'CHU-FGC', true, false),
  (107, 'Copo térmico 473 ml', 'Copo térmico para personalização.', 'Copos e garrafas', 25.00, '', '473 ml', 'Foto aguardando envio', 'COP-TER-473', true, false)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  price = EXCLUDED.price,
  dimensions = EXCLUDED.dimensions,
  capacity = EXCLUDED.capacity,
  image_note = EXCLUDED.image_note,
  sku = EXCLUDED.sku,
  published = EXCLUDED.published,
  featured = EXCLUDED.featured;

-- Update sequence to continue after the highest explicit ID
SELECT setval('public.products_id_seq', 107, true);