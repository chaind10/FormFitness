import {
  mapOffNutrients,
  normalizeOffProduct,
  normalizeOffProductResponse,
  normalizeOffSearchResponse,
  safeOffImageUrl,
} from '@shared/normalize-off.ts';

const nutella = {
  code: '3017620422003',
  product_name: 'Nutella',
  brands: 'Ferrero, Nutella',
  quantity: '400 g',
  product_quantity: '400',
  product_quantity_unit: 'g',
  serving_size: '15 g',
  serving_quantity: 15,
  image_front_small_url: 'https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.633.200.jpg',
  nutriments: {
    'energy-kcal_100g': 539,
    'energy-kj_100g': 2252,
    proteins_100g: 6.3,
    carbohydrates_100g: 57.5,
    sugars_100g: 56.3,
    fat_100g: 30.9,
    'saturated-fat_100g': 10.6,
    salt_100g: 0.107,
    'vitamin-c_100g': 0.0036,
  },
};

describe('mapOffNutrients', () => {
  it('converts grams to mg/µg and derives sodium from salt', () => {
    const n = mapOffNutrients(nutella.nutriments, 'g');
    expect(n.energy_kcal).toBe(539);
    expect(n.sodium_mg).toBeCloseTo(42.8, 1);
    expect(n.vitamin_c_mg).toBeCloseTo(3.6, 5);
  });

  it('prefers sodium over salt when both exist', () => {
    expect(mapOffNutrients({ sodium_100g: 0.5, salt_100g: 10 }, 'g').sodium_mg).toBe(500);
  });

  it('falls back to kJ when kcal is missing', () => {
    expect(mapOffNutrients({ 'energy-kj_100g': 418.4 }, 'g').energy_kcal).toBe(100);
    expect(mapOffNutrients({ energy_100g: 836.8 }, 'g').energy_kcal).toBe(200);
  });

  it('converts alcohol % vol to grams for liquids only', () => {
    expect(mapOffNutrients({ alcohol_100g: 5 }, 'ml').alcohol_g).toBeCloseTo(3.945);
    expect(mapOffNutrients({ alcohol_100g: 5 }, 'g').alcohol_g).toBeUndefined();
  });

  it('accepts numeric strings with commas', () => {
    expect(mapOffNutrients({ proteins_100g: '6,3' }, 'g').protein_g).toBe(6.3);
  });
});

describe('normalizeOffProduct', () => {
  it('normalises a complete product', () => {
    const item = normalizeOffProduct(nutella)!;
    expect(item).toMatchObject({
      id: 'off:3017620422003',
      source: 'off',
      name: 'Nutella',
      brand: 'Ferrero',
      barcode: '3017620422003',
      baseUnit: 'g',
      defaultServingId: 'serving',
    });
    expect(item.servings).toEqual([
      { id: '100g', label: '100 g', amount: 100 },
      { id: 'serving', label: '15 g', amount: 15 },
      { id: 'package', label: 'Whole package (400 g)', amount: 400 },
    ]);
    expect(item.attribution).toMatch(/ODbL/);
  });

  it('detects liquids', () => {
    const item = normalizeOffProduct({ ...nutella, product_quantity_unit: 'ml', quantity: '330 ml' })!;
    expect(item.baseUnit).toBe('ml');
  });

  it('rejects invalid barcodes and nameless products', () => {
    expect(normalizeOffProduct({ ...nutella, code: '123' })).toBeNull();
    expect(normalizeOffProduct({ ...nutella, product_name: '', product_name_en: undefined })).toBeNull();
    expect(normalizeOffProduct(null)).toBeNull();
  });

  it('ignores absurd serving and package quantities', () => {
    const item = normalizeOffProduct({ ...nutella, serving_quantity: 999999, serving_size: undefined, product_quantity: 1e9 })!;
    expect(item.servings).toEqual([{ id: '100g', label: '100 g', amount: 100 }]);
    expect(item.defaultServingId).toBe('100g');
  });

  it('marks products without energy as incomplete', () => {
    expect(normalizeOffProduct({ ...nutella, nutriments: {} })!.isIncomplete).toBe(true);
  });
});

describe('safeOffImageUrl', () => {
  it('allows https Open Food Facts images only', () => {
    expect(safeOffImageUrl('https://images.openfoodfacts.org/a.jpg')).toBe('https://images.openfoodfacts.org/a.jpg');
    expect(safeOffImageUrl('http://images.openfoodfacts.org/a.jpg')).toBeUndefined();
    expect(safeOffImageUrl('https://evil.example.com/a.jpg')).toBeUndefined();
    expect(safeOffImageUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeOffImageUrl('https://images.openfoodfacts.org.evil.com/a.jpg')).toBeUndefined();
  });
});

describe('response normalisers', () => {
  it('returns null for not-found products', () => {
    expect(normalizeOffProductResponse({ status: 0, status_verbose: 'product not found' })).toBeNull();
    expect(normalizeOffProductResponse({ status: 1, product: nutella })?.id).toBe('off:3017620422003');
  });

  it('reads both search formats', () => {
    expect(normalizeOffSearchResponse({ products: [nutella, { code: 'bad' }] })).toHaveLength(1);
    expect(normalizeOffSearchResponse({ hits: [nutella] })).toHaveLength(1);
    expect(normalizeOffSearchResponse('garbage')).toEqual([]);
  });
});
