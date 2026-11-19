// zod/mini keeps the panel bundle small: this module is bundled into dist/ui.js.
import * as z from "zod/mini";

/** Wire contract of `GET /ping`, shared by the server entry and the panel entry. */
export const pingResponseSchema = z.object({ userId: z.string() });

export type PingResponse = z.output<typeof pingResponseSchema>;
