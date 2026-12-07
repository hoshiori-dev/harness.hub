import { defineCollection } from "astro:content";
import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

function assertRegularEntryFiles(context: { config: { root: URL } }, fileName: string): void {
  const root = fileURLToPath(new URL("../skills", context.config.root));
  if (!lstatSync(root).isDirectory()) throw new Error("skills must be a directory");
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error(`skills/${entry.name} must not be a symbolic link`);
    if (!entry.isDirectory()) continue;
    const target = lstatSync(join(root, entry.name, fileName), { throwIfNoEntry: false });
    if (target && !target.isFile()) {
      throw new Error(`skills/${entry.name}/${fileName} must be a regular file`);
    }
  }
}

// Entries live outside `site/` under `skills/` and are read where they are:
// the site never keeps a copy of their text.
const hubGlob = glob({
  base: "../skills",
  pattern: "*/SKILL.md",
  generateId: ({ entry }) => entry.split("/")[0] ?? entry,
});

const readmeGlob = glob({
  base: "../skills",
  pattern: "*/README.md",
  generateId: ({ entry }) => entry.split("/")[0] ?? entry,
});

const hub = defineCollection({
  loader: {
    ...hubGlob,
    async load(context) {
      // The glob loader follows links before the file tree can filter them.
      assertRegularEntryFiles(context, "SKILL.md");
      await hubGlob.load(context);
    },
  },
  schema: z.object({
    name: z.string(),
    description: z.string(),
    license: z.string().optional(),
    // `just hub-check` owns the rule that every value is a string; the site
    // reads the keys it shows and ignores a value of another type.
    metadata: z.record(z.string(), z.unknown()).optional(),
  }),
});

const hubReadme = defineCollection({
  loader: {
    ...readmeGlob,
    async load(context) {
      assertRegularEntryFiles(context, "README.md");
      await readmeGlob.load(context);
    },
  },
  schema: z.object({
    tags: z.array(z.string()),
    "based-on": z.array(z.string()).optional(),
  }),
});

export const collections = { hub, hubReadme };
