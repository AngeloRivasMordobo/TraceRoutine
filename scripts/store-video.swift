// TR-80: puts a store video together from stills of the app (store/media/README.md). scripts/store-media.mjs compiles
// this file with swiftc and runs it with one argument, the path of a JSON spec:
//
//   out, width, height, fps, seconds, bitrate   the file to write, and what it is
//   ground  [r, g, b]                             the colour behind the footage
//   crop    [x, y, width, height]                 the part of each still that is shown, in the still's pixels
//   dest    [x, y, width, height]                 where that part goes in the frame, from the top left
//   dissolve                                      the seconds a still takes to come in over the one before
//   stills  [{ file, at }]                        the stills, each with the second it starts to show at
//   layers  [{ file, from, to, fade }]            PNGs of the frame's size drawn over the footage between two seconds,
//                                                 fading in and out over `fade` (a layer that lasts to the end stays)
//
// The file is an MP4: H.264 High Profile Level 4.0, progressive, a constant frame rate, BT.709, with a silent stereo
// AAC track at 44.1 kHz and 256 kbps, the format App Store Connect's App Preview specification gives. Nothing here
// knows about the app: every colour, size and second comes from the spec.
import AVFoundation
import CoreGraphics
import CoreVideo
import Foundation
import ImageIO

struct Still: Decodable {
  let file: String
  let at: Double
}
struct Layer: Decodable {
  let file: String
  let from: Double
  let to: Double
  let fade: Double
}
struct Spec: Decodable {
  let out: String
  let width: Int
  let height: Int
  let fps: Int
  let seconds: Double
  let bitrate: Int
  let ground: [Double]
  let crop: [Double]
  let dest: [Double]
  let dissolve: Double
  let stills: [Still]
  let layers: [Layer]
}

func fail(_ message: String) -> Never {
  FileHandle.standardError.write(Data("store-video: \(message)\n".utf8))
  exit(1)
}

func load(_ path: String) -> CGImage {
  guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil), let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    fail("cannot read the image \(path)")
  }
  return image
}

guard CommandLine.arguments.count == 2, let json = FileManager.default.contents(atPath: CommandLine.arguments[1]) else {
  fail("usage: store-video <spec.json>")
}
let spec: Spec
do { spec = try JSONDecoder().decode(Spec.self, from: json) } catch { fail("the spec does not read: \(error)") }
guard !spec.stills.isEmpty, spec.stills[0].at == 0, spec.ground.count == 3, spec.crop.count == 4, spec.dest.count == 4 else { fail("the spec needs a still at second 0, a ground, a crop and a dest") }

let width = spec.width
let height = spec.height
// Device RGB throughout: the stills are sRGB screenshots, and their values go into the video as they are.
let space = CGColorSpaceCreateDeviceRGB()
let bitmap = CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
let whole = CGRect(x: 0, y: 0, width: width, height: height)

/// A still as a whole frame: the ground, and the still's shown part where it goes.
func frame(of still: Still) -> CGImage {
  let image = load(still.file)
  guard let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: space, bitmapInfo: bitmap) else { fail("no drawing context") }
  context.setFillColor(red: spec.ground[0] / 255, green: spec.ground[1] / 255, blue: spec.ground[2] / 255, alpha: 1)
  context.fill(whole)
  // Core Graphics counts rows from the bottom; the spec counts them from the top.
  let dest = CGRect(x: spec.dest[0], y: Double(height) - spec.dest[1] - spec.dest[3], width: spec.dest[2], height: spec.dest[3])
  let sx = spec.dest[2] / spec.crop[2]
  let sy = spec.dest[3] / spec.crop[3]
  let all = CGRect(
    x: spec.dest[0] - spec.crop[0] * sx,
    y: Double(height) - (spec.dest[1] - spec.crop[1] * sy) - Double(image.height) * sy,
    width: Double(image.width) * sx,
    height: Double(image.height) * sy)
  context.clip(to: dest)
  context.interpolationQuality = .high
  context.draw(image, in: all)
  guard let made = context.makeImage() else { fail("no frame of \(still.file)") }
  return made
}

var frames: [Int: CGImage] = [:]
/// The frame of still `index`, keeping only the two a dissolve needs.
func stillFrame(_ index: Int) -> CGImage {
  if let made = frames[index] { return made }
  frames = frames.filter { $0.key == index - 1 }
  let made = frame(of: spec.stills[index])
  frames[index] = made
  return made
}

let layers = spec.layers.map { (layer: $0, image: load($0.file)) }
for layer in layers where layer.image.width != width || layer.image.height != height {
  fail("\(layer.layer.file) is \(layer.image.width) × \(layer.image.height), not the frame's \(width) × \(height)")
}

/// How much of a layer shows at second `t`.
func opacity(_ layer: Layer, _ t: Double) -> Double {
  if t < layer.from || t >= layer.to { return 0 }
  if layer.fade <= 0 { return 1 }
  let up = layer.from <= 0 ? 1 : min(1, (t - layer.from) / layer.fade)
  let down = layer.to >= spec.seconds ? 1 : min(1, (layer.to - t) / layer.fade)
  let x = max(0, min(up, down))
  return x * x * (3 - 2 * x)
}

func draw(second t: Double, into context: CGContext) {
  var index = 0
  while index + 1 < spec.stills.count && spec.stills[index + 1].at <= t { index += 1 }
  let since = t - spec.stills[index].at
  if index > 0 && spec.dissolve > 0 && since < spec.dissolve {
    let x = since / spec.dissolve
    context.setAlpha(1)
    context.draw(stillFrame(index - 1), in: whole)
    context.setAlpha(x * x * (3 - 2 * x))
    context.draw(stillFrame(index), in: whole)
  } else {
    context.setAlpha(1)
    context.draw(stillFrame(index), in: whole)
  }
  for layer in layers {
    let a = opacity(layer.layer, t)
    if a <= 0 { continue }
    context.setAlpha(a)
    context.draw(layer.image, in: whole)
  }
}

let out = URL(fileURLWithPath: spec.out)
try? FileManager.default.removeItem(at: out)
let writer: AVAssetWriter
do { writer = try AVAssetWriter(outputURL: out, fileType: .mp4) } catch { fail("cannot write \(spec.out): \(error)") }
writer.shouldOptimizeForNetworkUse = true

let video = AVAssetWriterInput(
  mediaType: .video,
  outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: width,
    AVVideoHeightKey: height,
    AVVideoColorPropertiesKey: [
      AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
      AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
      AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
    ],
    AVVideoCompressionPropertiesKey: [
      AVVideoAverageBitRateKey: spec.bitrate,
      AVVideoProfileLevelKey: AVVideoProfileLevelH264High40,
      AVVideoH264EntropyModeKey: AVVideoH264EntropyModeCABAC,
      AVVideoExpectedSourceFrameRateKey: spec.fps,
      AVVideoMaxKeyFrameIntervalKey: spec.fps,
      AVVideoAllowFrameReorderingKey: false,
    ],
  ])
video.expectsMediaDataInRealTime = false
video.mediaTimeScale = CMTimeScale(spec.fps * 100)
let adaptor = AVAssetWriterInputPixelBufferAdaptor(
  assetWriterInput: video,
  sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: width,
    kCVPixelBufferHeightKey as String: height,
  ])

let sampleRate = 44100
var stereo = AudioChannelLayout()
stereo.mChannelLayoutTag = kAudioChannelLayoutTag_Stereo
let audio = AVAssetWriterInput(
  mediaType: .audio,
  outputSettings: [
    AVFormatIDKey: kAudioFormatMPEG4AAC,
    AVSampleRateKey: sampleRate,
    AVNumberOfChannelsKey: 2,
    AVEncoderBitRateKey: 256_000,
    AVChannelLayoutKey: Data(bytes: &stereo, count: MemoryLayout<AudioChannelLayout>.size),
  ])
audio.expectsMediaDataInRealTime = false

guard writer.canAdd(video), writer.canAdd(audio) else { fail("the writer takes no H.264 or AAC track with these settings") }
writer.add(video)
writer.add(audio)
guard writer.startWriting() else { fail("cannot start writing: \(String(describing: writer.error))") }
writer.startSession(atSourceTime: .zero)

var pcm = AudioStreamBasicDescription(
  mSampleRate: Float64(sampleRate), mFormatID: kAudioFormatLinearPCM, mFormatFlags: kLinearPCMFormatFlagIsSignedInteger | kLinearPCMFormatFlagIsPacked,
  mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2, mBitsPerChannel: 16, mReserved: 0)
var pcmFormat: CMAudioFormatDescription?
guard CMAudioFormatDescriptionCreate(allocator: kCFAllocatorDefault, asbd: &pcm, layoutSize: MemoryLayout<AudioChannelLayout>.size, layout: &stereo, magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &pcmFormat) == noErr, let pcmFormat else {
  fail("no audio format")
}

/// Silence: `count` stereo samples from sample `start` on.
func silence(from start: Int, count: Int) -> CMSampleBuffer {
  var block: CMBlockBuffer?
  let bytes = count * 4
  guard CMBlockBufferCreateWithMemoryBlock(allocator: kCFAllocatorDefault, memoryBlock: nil, blockLength: bytes, blockAllocator: kCFAllocatorDefault, customBlockSource: nil, offsetToData: 0, dataLength: bytes, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &block) == noErr,
    let block, CMBlockBufferFillDataBytes(with: 0, blockBuffer: block, offsetIntoDestination: 0, dataLength: bytes) == noErr
  else { fail("no audio buffer") }
  var sample: CMSampleBuffer?
  guard CMAudioSampleBufferCreateReadyWithPacketDescriptions(allocator: kCFAllocatorDefault, dataBuffer: block, formatDescription: pcmFormat, sampleCount: count, presentationTimeStamp: CMTime(value: CMTimeValue(start), timescale: CMTimeScale(sampleRate)), packetDescriptions: nil, sampleBufferOut: &sample) == noErr, let sample else {
    fail("no audio sample")
  }
  return sample
}

let total = Int((spec.seconds * Double(spec.fps)).rounded())
let samples = Int((spec.seconds * Double(sampleRate)).rounded())
/// A quarter of a second of silence at a time.
let chunk = sampleRate / 4

func appendFrame(_ frameIndex: Int) {
  guard let pool = adaptor.pixelBufferPool else { fail("no pixel buffers: \(String(describing: writer.error))") }
  var made: CVPixelBuffer?
  guard CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &made) == kCVReturnSuccess, let buffer = made else { fail("no pixel buffer") }
  CVPixelBufferLockBaseAddress(buffer, [])
  guard let context = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: width, height: height, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: space, bitmapInfo: bitmap) else { fail("no context on the pixel buffer") }
  draw(second: Double(frameIndex) / Double(spec.fps), into: context)
  CVPixelBufferUnlockBaseAddress(buffer, [])
  guard adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(frameIndex), timescale: CMTimeScale(spec.fps))) else { fail("frame \(frameIndex) was not taken: \(String(describing: writer.error))") }
}

// The writer lays the two tracks side by side and takes more of one only while the other keeps up, so each turn gives
// it the track that is behind, if it is ready for it, or else the other one.
var frameIndex = 0
var written = 0
var idle = 0
while frameIndex < total || written < samples {
  let videoAt = frameIndex < total ? Double(frameIndex) / Double(spec.fps) : Double.infinity
  let audioAt = written < samples ? Double(written) / Double(sampleRate) : Double.infinity
  let wantsAudio = written < samples && audio.isReadyForMoreMediaData
  let wantsVideo = frameIndex < total && video.isReadyForMoreMediaData
  if wantsAudio && (audioAt <= videoAt || !wantsVideo) {
    let count = min(chunk, samples - written)
    guard audio.append(silence(from: written, count: count)) else { fail("the audio was not taken: \(String(describing: writer.error))") }
    written += count
    if written >= samples { audio.markAsFinished() }
    idle = 0
  } else if wantsVideo {
    appendFrame(frameIndex)
    frameIndex += 1
    if frameIndex >= total { video.markAsFinished() }
    idle = 0
  } else {
    usleep(2000)
    idle += 2
    if idle > 30000 { fail("the writer stopped taking data at frame \(frameIndex) of \(total): \(String(describing: writer.error))") }
  }
}
writer.endSession(atSourceTime: CMTime(value: CMTimeValue(total), timescale: CMTimeScale(spec.fps)))
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
guard writer.status == .completed else { fail("the file was not finished: \(String(describing: writer.error))") }
