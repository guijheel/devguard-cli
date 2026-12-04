import { useMemo } from 'react';
import { add } from '@fixture/utils';
import { double } from '#/math';

export function total(values: number[]): number {
  return useMemo(() => add(double(values.length)), [values.length]);
}
