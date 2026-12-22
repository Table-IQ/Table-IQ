import AppKit
import CoreGraphics
import Foundation

// Usage: measure_window <app_bundle_path> <timeout_seconds>
// Launches <app_bundle_path> via `open -n -a`, polls onscreen layer-0 windows every 5 ms,
// and prints one JSON object to stdout.

guard CommandLine.arguments.count >= 3,
      let timeoutSec = Double(CommandLine.arguments[2]) else {
    fputs("{\"launched\":false,\"reason\":\"invalid arguments\"}\n", stdout)
    exit(2)
}

let appPath = CommandLine.arguments[1]
let appURL = URL(fileURLWithPath: appPath)
let appName = appURL.deletingPathExtension().lastPathComponent

func jsonEscape(_ s: String) -> String {
    s.replacingOccurrences(of: "\\", with: "\\\\")
     .replacingOccurrences(of: "\"", with: "\\\"")
     .replacingOccurrences(of: "\n", with: " ")
}

func bundlePIDs() -> Set<Int32> {
    var result = Set<Int32>()
    for app in NSWorkspace.shared.runningApplications {
        if let url = app.bundleURL, url.standardizedFileURL.path == appURL.standardizedFileURL.path {
            result.insert(app.processIdentifier)
        } else if let exec = app.executableURL, exec.path.hasPrefix(appURL.standardizedFileURL.path + "/") {
            result.insert(app.processIdentifier)
        }
    }
    return result
}

func firstMainWindow(for pids: Set<Int32>) -> (Int32, Int, Int)? {
    guard !pids.isEmpty else { return nil }
    guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
        return nil
    }
    for win in list {
        guard let ownerPID = win[kCGWindowOwnerPID as String] as? Int32,
              pids.contains(ownerPID),
              let layer = win[kCGWindowLayer as String] as? Int,
              layer == 0,
              let bounds = win[kCGWindowBounds as String] as? [String: Any],
              let w = bounds["Width"] as? Double,
              let h = bounds["Height"] as? Double,
              w >= 700, h >= 450 else {
            continue
        }
        return (ownerPID, Int(w.rounded()), Int(h.rounded()))
    }
    return nil
}

let start = CFAbsoluteTimeGetCurrent()
let proc = Process()
proc.executableURL = URL(fileURLWithPath: "/usr/bin/open")
proc.arguments = ["-n", "-a", appPath]
do {
    try proc.run()
    proc.waitUntilExit()
} catch {
    print("{\"launched\":false,\"reason\":\"failed to spawn open: \(jsonEscape(error.localizedDescription))\"}")
    exit(0)
}

if proc.terminationStatus != 0 {
    print("{\"launched\":false,\"reason\":\"open exited with status \(proc.terminationStatus) for \(jsonEscape(appName))\"}")
    exit(0)
}

let deadline = start + timeoutSec
while CFAbsoluteTimeGetCurrent() < deadline {
    let pids = bundlePIDs()
    if let (pid, w, h) = firstMainWindow(for: pids) {
        let elapsedMs = (CFAbsoluteTimeGetCurrent() - start) * 1000.0
        print(String(format: "{\"launched\":true,\"cold_start_ms\":%.1f,\"pid\":%d,\"window_w\":%d,\"window_h\":%d}", elapsedMs, pid, w, h))
        exit(0)
    }
    Thread.sleep(forTimeInterval: 0.005)
}

print("{\"launched\":false,\"reason\":\"timed out after \(Int(timeoutSec))s waiting for onscreen window >=700x450\"}")
exit(0)
