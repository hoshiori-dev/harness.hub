import type { APIRoute } from "astro";
import { hubEntries, llmsText } from "../lib/hub";

// `/llms.txt`: the index an agent starts from. It links every hub entry's
// `SKILL.md` and points to `harness.md` for the format specification and
// plugin documentation.
export const GET: APIRoute = async () => {
  return new Response(llmsText(await hubEntries()), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
