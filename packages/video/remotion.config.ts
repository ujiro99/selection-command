// Remotion CLI / Studio configuration.
// See https://www.remotion.dev/docs/config
import { Config } from "@remotion/cli/config"

Config.setVideoImageFormat("jpeg")
Config.setJpegQuality(95)
Config.setCodec("h264")
// Store / Product Hunt uploads are re-encoded anyway, so prefer quality.
Config.setCrf(16)
Config.setPixelFormat("yuv420p")
Config.setOverwriteOutput(true)
