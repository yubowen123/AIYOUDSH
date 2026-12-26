// Harness 0.3 streams only volatile top-level Schemastery fields to the browser.
import schema from '@deepseek-ai/schemastery';
export const Config = schema.object({
  recentViewLimit: schema.natural().default(10).volatile(),
});
