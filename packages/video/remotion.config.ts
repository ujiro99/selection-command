// Remotion CLI / Studio configuration.
// See https://www.remotion.dev/docs/config
import { Config } from "@remotion/cli/config"
import { createWebpackOverride } from "./webpack-override"

Config.setVideoImageFormat("jpeg")
Config.setJpegQuality(95)
Config.setCodec("h264")
// Store / Product Hunt uploads are re-encoded anyway, so prefer quality.
Config.setCrf(16)
Config.setPixelFormat("yuv420p")
Config.setOverwriteOutput(true)
// Eligible for the free Remotion license (individuals and companies of up to
// 3 people). See https://www.remotion.dev/license
Config.setPublicLicenseKey("free-license")

// The CLI and Studio run from packages/video.
Config.overrideWebpackConfig(createWebpackOverride(process.cwd()))
