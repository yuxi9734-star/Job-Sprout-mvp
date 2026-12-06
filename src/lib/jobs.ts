import { z } from "zod";

export const jobSchema = z.object({
  title: z.string().min(2),
  company: z.string().min(2),
  city: z.string().min(1),
  salary: z.string().min(1),
  sourceUrl: z.url(),
  sourceIndex: z.number().int().nonnegative(),
  overall: z.number().int().min(0).max(100),
  skills: z.number().int().min(0).max(100),
  experience: z.number().int().min(0).max(100),
  direction: z.number().int().min(0).max(100),
  reason: z.string().min(20),
  resumeEvidence: z.string().min(2),
  jdHighlights: z.array(z.string().min(3)).min(1).max(5),
  gaps: z.array(z.string()).max(4),
});
export type Job = z.infer<typeof jobSchema>;

export const optimizationSchema = z.object({
  strengthen: z.array(z.object({ location: z.string(), original: z.string(), change: z.string(), why: z.string() })).max(3),
  quickWins: z.array(z.object({ location: z.string(), original: z.string(), change: z.string(), why: z.string() })).max(3),
  reposition: z.object({ angle: z.string(), action: z.string(), why: z.string() }),
  cautions: z.array(z.string()).max(4),
});
export type Optimization = z.infer<typeof optimizationSchema>;
