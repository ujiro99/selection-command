import { Composition } from "remotion"
import { EditSpecSchema } from "./edit-spec/schema"
import { EditVideo, calculateEditMetadata } from "./scenes/edit/EditVideo"

export function RemotionRoot() {
  return (
    <>
      {/*
       * Edits screen recordings by an EditSpec (docs/edit-spec.md).
       * Pass a spec with `--spec=specs/<name>.md`; defaultProps is only a
       * minimal placeholder that needs no recording. It stays an inline
       * literal so that the Studio can save edits from the Props panel back
       * to this file.
       * width / height / fps / duration come from the props.
       */}
      <Composition
        id="Edit"
        component={EditVideo}
        schema={EditSpecSchema}
        calculateMetadata={calculateEditMetadata}
        width={1920}
        height={1080}
        fps={30}
        durationInFrames={300}
        defaultProps={{
          version: 1,
          preset: "lp-intro",
          output: { width: 1920, height: 1080, fps: 30 },
          timeline: [
            {
              type: "titleCard",
              index: 1,
              title: "Search",
              subtitle:
                "Search the selected text using\nGoogle or other search engines.",
            },
            { type: "endCard", tagline: "Launch any action in a flash!" },
          ],
        }}
      />
    </>
  )
}
