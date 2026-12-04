import { z } from 'zod';

export const schema = z.object({ id: z.string() });

export async function loadPlugin(): Promise<unknown> {
  return import('./loader');
}
