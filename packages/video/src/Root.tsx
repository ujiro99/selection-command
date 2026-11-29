import { Composition, Folder } from "remotion"
import { FPS, SIZES } from "./config"
import { EditSpecSchema } from "./edit-spec/schema"
import { EditVideo, calculateEditMetadata } from "./scenes/edit/EditVideo"
import {
  GoogleSearchVideo,
  googleSearchDefaultProps,
  googleSearchDuration,
} from "./scenes/google-search/GoogleSearchVideo"

/*
 * All compositions. Each video is registered in every output size; the
 * scenes adapt their layout to the composition size.
 */
export function RemotionRoot() {
  return (
    <>
      <Folder name="GoogleSearch">
        <Composition
          id="GoogleSearch"
          component={GoogleSearchVideo}
          fps={FPS}
          {...SIZES.landscape}
          durationInFrames={googleSearchDuration(googleSearchDefaultProps)}
          defaultProps={googleSearchDefaultProps}
          calculateMetadata={({ props }) => ({
            durationInFrames: googleSearchDuration(props),
          })}
        />
        <Composition
          id="GoogleSearch-4x3"
          component={GoogleSearchVideo}
          fps={FPS}
          {...SIZES.standard}
          durationInFrames={googleSearchDuration(googleSearchDefaultProps)}
          defaultProps={googleSearchDefaultProps}
          calculateMetadata={({ props }) => ({
            durationInFrames: googleSearchDuration(props),
          })}
        />
      </Folder>
      {/*
       * Edits screen recordings by an EditSpec (docs/edit-spec.md).
       * defaultProps stays an inline literal so that the Studio can save
       * edits from the Props panel back to this file. Same as
       * specs/sample.md.
       * width / height / fps / duration come from the props.
       */}
      <Composition
        id="Edit"
        component={EditVideo}
        schema={EditSpecSchema}
        calculateMetadata={calculateEditMetadata}
        width={1440}
        height={1080}
        fps={30}
        durationInFrames={300}
        defaultProps={{
          version: 1,
          preset: "lp-intro",
          output: { width: 1440, height: 1080, fps: 30 },
          timeline: [
            {
              type: "titleCard",
              index: 1,
              title: "Search",
              subtitle:
                "Search the selected text using\nGoogle or other search engines.",
            },
            {
              type: "clip",
              src: "recordings/sample.mp4",
              in: 0,
              out: 8.6,
              speed: [{ from: 5.5, to: 7.5, rate: 2 }],
              camera: [
                { t: 0, move: "cut", zoom: 1.6, center: [0.4, 0.45] },
                {
                  t: 3.6,
                  move: { duration: 0.3, easing: "easeOut" },
                  zoom: 1.9,
                  center: [0.3, 0.45],
                },
                { t: 4.6, full: true },
                {
                  t: 6,
                  move: { duration: 0.6, easing: "easeInOut" },
                  region: [0.4, 0.1, 0.6, 0.9],
                },
              ],
              holdEnd: 1.5,
            },
            { type: "endCard", tagline: "Launch any action in a flash!" },
          ],
        }}
      />
    </>
  )
}
