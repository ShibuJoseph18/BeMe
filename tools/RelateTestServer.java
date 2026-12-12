import ai.relatedb.Database;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.util.*;

/** Synthetic contract tests only; never opens a phone's personal database. */
class RelateTestServer {
  public static void main(String[] args) throws Exception {
    var mapper = new ObjectMapper();
    try (var db = Database.open(args[0]); var conn = db.connect(); var reader = new BufferedReader(new InputStreamReader(System.in))) {
      String line;
      while ((line = reader.readLine()) != null) {
        Map request = mapper.readValue(line, Map.class);
        boolean transaction = Boolean.TRUE.equals(request.get("transaction"));
        try {
          if (transaction) conn.begin();
          var results = new ArrayList<Object>();
          for (Object raw : (List) request.get("queries")) {
            Map query = (Map) raw;
            results.add(conn.query((String) query.get("cypher"), (Map<String, ?>) query.get("params")).rows());
          }
          if (transaction) conn.commit();
          System.out.println(mapper.writeValueAsString(Map.of("result", mapper.writeValueAsString(results))));
        } catch (Throwable error) {
          if (transaction) conn.rollback();
          System.out.println(mapper.writeValueAsString(Map.of("error", error.getMessage())));
        }
        System.out.flush();
      }
    }
  }
}
