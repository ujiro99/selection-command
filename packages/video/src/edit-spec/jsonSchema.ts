import { z } from "zod"
import { EditSpecSchema } from "./schema"

/** JSON Schema of EditSpec, as written to schema/edit-spec.schema.json. */
export function buildJsonSchema(): string {
  const schema = z.toJSONSchema(EditSpecSchema, {
    target: "draft-2020-12",
    // Refinements (e.g. in < out) are checked by zod only.
    unrepresentable: "any",
    // Share repeated definitions (e.g. Transition) via $defs.
    reused: "ref",
  })
  return (
    JSON.stringify(
      {
        ...schema,
        $id: "https://github.com/ujiro99/selection-command/packages/video/schema/edit-spec.schema.json",
        title: "EditSpec",
      },
      null,
      2,
    ) + "\n"
  )
}
