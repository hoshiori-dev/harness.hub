import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import type { APIRoute, GetStaticPaths } from "astro";
import { hubEntries, isPublishedRawFile } from "../../../lib/hub";

// Safe non-executable files of an entry, byte for byte, at their path inside
// the entry's directory: `SKILL.md` for the menu's actions and the agent
// prompt, the others for the links in the file structure and in the body.
export const getStaticPaths: GetStaticPaths = async () => {
  const entries = await hubEntries();
  return entries.flatMap((entry) =>
    entry.files.filter(isPublishedRawFile).map((file) => ({
      params: { name: entry.id, path: file },
      props: { source: join(entry.dir, file) },
    })),
  );
};

// What the local servers answer with. The built site is static files, and
// its host picks the type from the file's extension.
const TEXT = new Set([".txt", ".py", ".sh", ".ts", ".js", ".mjs", ".toml", ".yaml", ".yml", ".ini", ".cfg"]);

function contentType(file: string): string {
  const extension = extname(file).toLowerCase();
  if (extension === ".md") return "text/markdown; charset=utf-8";
  if (extension === ".json") return "application/json; charset=utf-8";
  if (TEXT.has(extension)) return "text/plain; charset=utf-8";
  return "application/octet-stream";
}

export const GET: APIRoute = async ({ props }) => {
  const source = props.source as string;
  // The bytes are passed on undecoded, so a binary file stays what it is.
  return new Response(new Uint8Array(await readFile(source)), {
    headers: { "Content-Type": contentType(source) },
  });
};
