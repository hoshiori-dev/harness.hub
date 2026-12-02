import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { APIRoute, GetStaticPaths } from "astro";
import { hubEntries, isPublishedRawFile } from "../../../lib/hub";

// Markdown files of an entry, byte for byte, at their path inside the entry's
// directory: `SKILL.md` for the menu's actions and the agent prompt, and any
// nested `.md` files linked from it. Non-Markdown files link to GitHub instead.
export const getStaticPaths: GetStaticPaths = async () => {
  const entries = await hubEntries();
  return entries.flatMap((entry) =>
    entry.files.filter(isPublishedRawFile).map((file) => ({
      params: { name: entry.id, path: file },
      props: { source: join(entry.dir, file) },
    })),
  );
};

export const GET: APIRoute = async ({ props }) => {
  const source = props.source as string;
  return new Response(new Uint8Array(await readFile(source)), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
