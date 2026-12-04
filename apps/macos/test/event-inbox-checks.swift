// Prüft EventInbox: Bündelung auf dem Haupt-Thread, Ersetzen überholter Zwischenstände.
func rpc(_ task: String, _ type: String, _ message: String, _ n: Int) -> [String: Any] {
  ["type": "rpc", "id": task, "event": ["type": type, "messageId": message, "n": n]]
}
func label(_ event: [String: Any]) -> String {
  guard let rpc = event["event"] as? [String: Any] else { return event["type"] as? String ?? "?" }
  return "\(event["id"] ?? ""):\(rpc["type"] ?? ""):\(rpc["messageId"] ?? ""):\(rpc["n"] ?? "")"
}
func expect(_ actual: [String], _ expected: [String], _ name: String) {
  if actual != expected {
    print("FAIL \(name)\n  erwartet: \(expected)\n  erhalten: \(actual)")
    exit(1)
  }
}
final class Collector { var batches: [[String]] = [] }
let collector = Collector()
let inbox = EventInbox { batch in
  precondition(Thread.isMainThread)
  collector.batches.append(batch.map(label))
}

inbox.add(rpc("t1", "message_update", "a", 1))
inbox.add(rpc("t1", "message_update", "a", 2))
inbox.add(rpc("t2", "message_update", "x", 1))
inbox.add(rpc("t1", "message_update", "a", 3))
inbox.add(rpc("t1", "message_update", "b", 1))
inbox.add(rpc("t1", "message_end", "a", 4))
inbox.add(rpc("t1", "message_update", "a", 5))
inbox.add(["type": "state"])
RunLoop.main.run(until: Date().addingTimeInterval(0.3))
expect(collector.batches.map { $0.joined(separator: " ") }, [
  "t1:message_update:a:3 t2:message_update:x:1 t1:message_update:b:1 t1:message_end:a:4 t1:message_update:a:5 state"
], "erste Lieferung")

let worker = Thread {
  for n in 1...200 { inbox.add(rpc("t3", "message_update", "z", n)) }
  inbox.add(rpc("t3", "message_end", "z", 201))
}
worker.start()
RunLoop.main.run(until: Date().addingTimeInterval(0.5))
let later = collector.batches.dropFirst().flatMap { $0 }
expect(Array(later.suffix(1)), ["t3:message_end:z:201"], "Ende kommt zuletzt")
expect(Array(later.filter { $0.hasPrefix("t3:message_update") }.suffix(1)), ["t3:message_update:z:200"],
  "jüngster Zwischenstand vor dem Ende")
print("ok")
