import { z } from "zod";

export const analysisSchema = z.object({
  summary: z.string().min(1),
  verdict: z.enum(["较匹配", "可尝试", "差距较大"]),
  requirements: z.array(z.object({
    requirement: z.string().min(1),
    jdEvidence: z.string().min(1),
    resumeEvidence: z.string().min(1),
    status: z.enum(["有证据", "待确认", "未体现"]),
    explanation: z.string().min(1),
  })).max(6),
  edits: z.array(z.object({
    original: z.string().min(1),
    proposed: z.string().min(1),
    reason: z.string().min(1),
  })).max(3),
  cautions: z.array(z.string()).max(4),
});

export type Analysis = z.infer<typeof analysisSchema>;

export const analysisJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    verdict: { type: "string", enum: ["较匹配", "可尝试", "差距较大"] },
    requirements: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        properties: {
          requirement: { type: "string" },
          jdEvidence: { type: "string" },
          resumeEvidence: { type: "string" },
          status: { type: "string", enum: ["有证据", "待确认", "未体现"] },
          explanation: { type: "string" },
        },
        required: ["requirement", "jdEvidence", "resumeEvidence", "status", "explanation"],
      },
    },
    edits: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        properties: {
          original: { type: "string" },
          proposed: { type: "string" },
          reason: { type: "string" },
        },
        required: ["original", "proposed", "reason"],
      },
    },
    cautions: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "verdict", "requirements", "edits", "cautions"],
} as const;
