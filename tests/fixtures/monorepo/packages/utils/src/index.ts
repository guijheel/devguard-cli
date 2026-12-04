import { format } from 'date-fns';

export function add(left: number, right: number): number {
  return left + right;
}

export const today = (): string => format(new Date(), 'yyyy-MM-dd');
