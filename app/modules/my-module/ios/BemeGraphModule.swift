import ExpoModulesCore
import Foundation
import CoreFoundation
import Relate

public class BemeGraphModule: Module {
  private let queue = DispatchQueue(label: "dev.beme.graph")
  private var database: Database?
  private var connection: Connection?

  private func value(_ input: Any) throws -> CypherValue {
    if input is NSNull { return .null }
    if let n = input as? NSNumber {
      if CFGetTypeID(n) == CFBooleanGetTypeID() { return .bool(n.boolValue) }
      return n.doubleValue.rounded() == n.doubleValue ? .int(n.int64Value) : .float(n.doubleValue)
    }
    if let s = input as? String { return .string(s) }
    if let a = input as? [Any] { return .list(try a.map(value)) }
    if let m = input as? [String: Any] { return .map(try m.mapValues(value)) }
    throw NSError(domain: "BeMe", code: 1, userInfo: [NSLocalizedDescriptionKey: "Unsupported graph parameter"])
  }
  public func definition() -> ModuleDefinition {
    Name("BemeGraph")
    AsyncFunction("open") { () in
      if self.database == nil {
        var root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("BeMe", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        var resources = URLResourceValues()
        resources.isExcludedFromBackup = true
        try root.setResourceValues(resources)
        self.database = try Database(path: root.appendingPathComponent("graph").path)
        self.connection = try self.database!.connect()
        var media = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("beme-media", isDirectory: true)
        try FileManager.default.createDirectory(at: media, withIntermediateDirectories: true)
        try media.setResourceValues(resources)
      }
    }.runOnQueue(queue)
    AsyncFunction("execute") { (queries: [[String: Any]], transaction: Bool) -> String in
      guard let conn = self.connection else { throw NSError(domain: "BeMe", code: 2) }
      if transaction { try conn.begin() }
      do {
        let rows = try queries.map { query -> [[String?]] in
          let params = try (query["params"] as? [String: Any] ?? [:]).mapValues(self.value)
          let result = try conn.query(query["cypher"] as! String, params)
          return result.rows.map { row in row.map { item in
            if case .string(let text) = item { return text }
            return nil
          } }
        }
        if transaction { _ = try conn.commit() }
        return String(data: try JSONSerialization.data(withJSONObject: rows), encoding: .utf8)!
      } catch {
        if transaction { try? conn.rollback() }
        throw error
      }
    }.runOnQueue(queue)
    AsyncFunction("clear") { () in
      _ = try self.connection?.query("MATCH (n) DETACH DELETE n")
      try self.database?.checkpoint()
    }.runOnQueue(queue)
    OnDestroy {
      self.queue.sync { self.connection = nil; self.database = nil }
    }
  }
}
