import { test } from 'vitest';
import { TEN } from '../src/rules/house.ts';
import { soak } from './soak.ts';

test('10日のルールで無作為に指し切る', () => soak(TEN, 500, 150));
