// Writes schema/edit-spec.schema.json from the zod schema.
import { writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { buildJsonSchema } from "../src/edit-spec/jsonSchema"

const out = fileURLToPath(
  new URL("../schema/edit-spec.schema.json", import.meta.url),
)
writeFileSync(out, buildJsonSchema())
console.log(`Wrote ${out}`)
