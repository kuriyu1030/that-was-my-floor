import { test } from 'vitest';
import { PLAN } from '../src/rules/state.ts';
import { soak } from './soak.ts';

test('計画書どおりのルールで無作為に指し切る', () => soak(PLAN, 0, 240));
