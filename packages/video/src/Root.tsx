import { Composition, Folder } from "remotion"
import { FPS, SIZES } from "./config"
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
    </>
  )
}
