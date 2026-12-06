import { describe, expect, it } from 'vitest';
import { buildCityQueryVariants } from '../src/main/services/LocationService';

describe('buildCityQueryVariants', () => {
  it('keeps a plain city name as a single variant', () => {
    expect(buildCityQueryVariants('Bengkulu')).toEqual(['Bengkulu']);
  });

  it('tries the bare name after an Indonesian administrative prefix', () => {
    expect(buildCityQueryVariants('Kota Bengkulu')).toEqual(['Kota Bengkulu', 'Bengkulu']);
    expect(buildCityQueryVariants('Kabupaten Bandung')).toEqual(['Kabupaten Bandung', 'Bandung']);
    expect(buildCityQueryVariants('Kab. Bogor')).toEqual(['Kab. Bogor', 'Bogor']);
  });

  it('ignores a prefix-only or too-short query', () => {
    expect(buildCityQueryVariants('  Kota  ')).toEqual(['Kota']);
    expect(buildCityQueryVariants('A')).toEqual([]);
  });
});
