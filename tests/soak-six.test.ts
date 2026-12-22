import { test } from 'vitest';
import { SIX } from '../src/rules/house.ts';
import { soak } from './soak.ts';

test('6日のルールで無作為に指し切る', () => soak(SIX, 0, 240));
