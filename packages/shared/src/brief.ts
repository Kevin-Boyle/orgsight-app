import { z } from 'zod';

export const briefView = z.object({
  id: z.string(), kind: z.enum(['team', 'account']), title: z.string(), subtitle: z.string(), preparedAt: z.string(),
  sections: z.array(z.object({ title: z.string(), lines: z.array(z.object({ text: z.string(), refs: z.array(z.number()).min(1), inferred: z.boolean() })) })),
  sources: z.array(z.string()), markdown: z.string(),
});
export type BriefView = z.infer<typeof briefView>;
/** Leave out the user's own entries and notes, for a brief that will be passed on. */
export const briefQuery = z.object({ mine: z.enum(['yes', 'no']).default('yes') });
