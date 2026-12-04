import Foundation

/// Nimmt Ereignisse vom Lese-Thread an und reicht sie gesammelt an den Haupt-Thread.
/// Ein Streaming-Zwischenstand ersetzt den noch nicht verarbeiteten Vorgänger derselben
/// Nachricht, solange danach kein anderes Ereignis dieses Chats kam. So staut sich beim
/// Host nichts, auch wenn das Rendern einmal länger dauert.
final class EventInbox: @unchecked Sendable {
  private let lock = NSLock()
  private var events: [[String: Any]] = []
  private var scheduled = false
  private let deliver: @MainActor ([[String: Any]]) -> Void
  init(deliver: @escaping @MainActor ([[String: Any]]) -> Void) { self.deliver = deliver }

  func add(_ event: [String: Any]) {
    lock.lock()
    let key = Self.updateKey(event)
    if let key, let index = events.lastIndex(where: { Self.task($0) == Self.task(event) }),
      Self.updateKey(events[index]) == key
    {
      events[index] = event
    } else {
      events.append(event)
    }
    let schedule = !scheduled
    scheduled = true
    lock.unlock()
    if schedule { Task { @MainActor in self.deliver(self.take()) } }
  }

  private func take() -> [[String: Any]] {
    lock.lock()
    defer { lock.unlock() }
    let batch = events
    events = []
    scheduled = false
    return batch
  }

  private static func task(_ event: [String: Any]) -> String { event["id"] as? String ?? "" }
  private static func updateKey(_ event: [String: Any]) -> String? {
    guard event["type"] as? String == "rpc", let rpc = event["event"] as? [String: Any],
      rpc["type"] as? String == "message_update"
    else { return nil }
    return task(event) + "\u{0}" + (rpc["messageId"] as? String ?? "")
  }
}
