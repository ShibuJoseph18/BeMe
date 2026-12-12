package dev.beme.graph

import ai.relatedb.Database
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import java.io.File
import java.util.concurrent.Executors

class BemeGraphModule : Module() {
  private val executor = Executors.newSingleThreadExecutor()
  private var database: Database? = null
  private var connection: Database.Connection? = null
  private fun work(promise: Promise, body: () -> Any?) {
    executor.execute {
      try { promise.resolve(body()) }
      catch (error: Throwable) { promise.reject("ERR_BEME_GRAPH", "Private graph operation failed. Existing data has not been replaced.", error) }
    }
  }
  override fun definition() = ModuleDefinition {
    Name("BemeGraph")
    AsyncFunction("open") { promise: Promise -> work(promise) {
      if (database == null) {
        val context = appContext.reactContext ?: error("Application unavailable")
        val folder = File(context.noBackupFilesDir, "beme-graph")
        folder.mkdirs()
        database = Database.open(folder.absolutePath)
        connection = database!!.connect()
      }
      null
    } }
    AsyncFunction("execute") { queries: List<Map<String, Any?>>, transaction: Boolean, promise: Promise -> work(promise) {
      val conn = connection ?: error("Open graph first")
      if (transaction) conn.begin()
      try {
        val result = queries.map { query ->
          @Suppress("UNCHECKED_CAST")
          val params = query["params"] as? Map<String, Any?> ?: emptyMap()
          val normalized = params.mapValues { (_, v) -> if (v is Double && v % 1.0 == 0.0) v.toLong() else v }
          conn.query(query["cypher"] as String, normalized).rows().map { row -> row.map { value -> value?.toString() } }
        }
        if (transaction) conn.commit()
        JSONArray(result).toString()
      } catch (error: Throwable) {
        if (transaction) conn.rollback()
        throw error
      }
    } }
    AsyncFunction("clear") { promise: Promise -> work(promise) {
      val conn = connection ?: error("Open graph first")
      conn.query("MATCH (n) DETACH DELETE n")
      database!!.checkpoint()
      null
    } }
    OnDestroy {
      executor.execute { connection?.close(); database?.close(); connection = null; database = null }
      executor.shutdown()
    }
  }
}
