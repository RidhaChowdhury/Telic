import { fromOff, quickItem } from '../foods';

describe('Open Food Facts mapping', () => {
  it('uses per-serving values when present', () => {
    const f = fromOff({
      code: '123',
      product_name: 'Greek yogurt',
      brands: 'Fage, Total',
      serving_size: '170 g',
      serving_quantity: 170,
      nutriments: { 'energy-kcal_serving': 150, proteins_serving: 18, 'energy-kcal_100g': 88, proteins_100g: 10.6 },
    });
    expect(f?.perServing.kcal).toBe(150);
    expect(f?.perServing.proteinG).toBe(18);
    expect(f?.brand).toBe('Fage');
    expect(f?.servingLabel).toBe('170 g');
    expect(f?.key).toBe('off:123');
  });

  it('scales per-100 g by the serving weight', () => {
    const f = fromOff({
      code: '9',
      product_name: 'Rice',
      serving_quantity: '50',
      nutriments: { 'energy-kcal_100g': 360, proteins_100g: 7 },
    });
    expect(f?.perServing.kcal).toBe(180);
    expect(f?.perServing.proteinG).toBe(3.5);
  });

  it('falls back to 100 g, and drops products with no calories', () => {
    expect(fromOff({ product_name: 'Oil', nutriments: { 'energy-kcal_100g': 884 } })?.servingLabel).toBe('100 g');
    expect(fromOff({ product_name: 'Mystery', nutriments: {} })).toBeNull();
    expect(fromOff({ nutriments: { 'energy-kcal_100g': 1 } })).toBeNull();
  });

  it('builds a quick-add item', () => {
    const q = quickItem(' Burrito ', 640.4, 30);
    expect(q.perServing.kcal).toBe(640);
    expect(q.name).toBe('Burrito');
  });
});
