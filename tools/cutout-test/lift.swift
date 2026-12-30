// Cuts clothing out of photos with Apple's subject-lift engine, the same family of tool the iPhone uses.
// Usage: lift <photos-dir> <out-dir>
import CoreImage
import Foundation
import Vision

let maxSide: CGFloat = 1400
let args = CommandLine.arguments
guard args.count == 3 else {
  print("usage: lift <photos-dir> <out-dir>")
  exit(2)
}
let photosDir = URL(fileURLWithPath: args[1])
let outDir = URL(fileURLWithPath: args[2])
let context = CIContext()
let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!
let extensions: Set<String> = ["jpg", "jpeg", "png", "heic", "heif", "webp"]

let files = try FileManager.default
  .contentsOfDirectory(at: photosDir, includingPropertiesForKeys: nil)
  .filter { extensions.contains($0.pathExtension.lowercased()) }
  .sorted { $0.lastPathComponent < $1.lastPathComponent }

if files.isEmpty { print("no photos in \(photosDir.path)") }

for file in files {
  let name = file.deletingPathExtension().lastPathComponent
  // Honors the camera's rotation tag, so sideways photos come out upright.
  guard var image = CIImage(contentsOf: file, options: [.applyOrientationProperty: true]) else {
    print("\(name): could not read")
    continue
  }
  let scale = min(1, maxSide / max(image.extent.width, image.extent.height))
  image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
  image = image.transformed(
    by: CGAffineTransform(translationX: -image.extent.minX, y: -image.extent.minY))
  let size = CGRect(
    x: 0, y: 0, width: image.extent.width.rounded(.down), height: image.extent.height.rounded(.down))
  image = image.cropped(to: size)

  try context.writeJPEGRepresentation(
    of: image, to: outDir.appendingPathComponent("\(name)-original.jpg"), colorSpace: sRGB)

  let handler = VNImageRequestHandler(ciImage: image)
  let request = VNGenerateForegroundInstanceMaskRequest()
  try handler.perform([request])
  guard let result = request.results?.first, !result.allInstances.isEmpty else {
    print("\(name): no subject")
    continue
  }
  let buffer = try result.generateMaskedImage(
    ofInstances: result.allInstances, from: handler, croppedToInstancesExtent: false)
  let cutout = CIImage(cvPixelBuffer: buffer)
  try context.writePNGRepresentation(
    of: cutout, to: outDir.appendingPathComponent("\(name)-apple.png"), format: .RGBA8,
    colorSpace: sRGB)
  let same = cutout.extent.size == size.size
  print("\(name): \(result.allInstances.count) subject(s), \(Int(size.width))x\(Int(size.height)), same size: \(same)")
}
