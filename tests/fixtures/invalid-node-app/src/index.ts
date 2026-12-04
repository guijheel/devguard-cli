import axios from 'axios';
import isEqual from 'lodash/isEqual';
import { z } from 'zod';
import { helper } from './missing-helper';

export const schema = z.object({ ok: z.boolean() });

export const same = isEqual({}, {});

export const fetchValue = (): Promise<unknown> => axios.get('https://example.com');

export { helper };
