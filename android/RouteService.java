package in.raasta.roadguide;

import static in.raasta.roadguide.Atlas.*;

import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Runs on a worker. The default APK has no endpoint and no network permission. Connected builds
 * call only the publisher's HTTPS route server.
 */
final class RouteService {
  private final Files files;
  private Roads graph;

  RouteService(Files assets) {
    files = assets;
  }

  Roads.Result calculate(City from, City to, City via, String endpoint) throws IOException {
    if (!endpoint.isEmpty()) {
      try {
        return google(from, to, via, endpoint);
      } catch (Exception unavailable) {
        /* Retain on-device planning without logging the request. */
      }
    }
    if (graph == null) graph = new Roads(files.open("india.bin"));
    return graph.route(from, to, via);
  }

  private static JSONArray coords(City p) throws Exception {
    return new JSONArray().put(p.lat).put(p.lon);
  }

  private static Roads.Result google(City a, City b, City via, String endpoint) throws Exception {
    HttpsURLConnection c = (HttpsURLConnection) new URL(endpoint).openConnection();
    try {
      c.setInstanceFollowRedirects(false);
      c.setConnectTimeout(5000);
      c.setReadTimeout(9000);
      c.setUseCaches(false);
      c.setDoOutput(true);
      c.setRequestMethod("POST");
      c.setRequestProperty("Content-Type", "application/json");
      c.setRequestProperty("Origin", "https://appassets.androidplatform.net");
      JSONObject obj = new JSONObject().put("from", coords(a)).put("to", coords(b));
      if (via != null) obj.put("via", coords(via));
      byte[] body = obj.toString().getBytes(StandardCharsets.UTF_8);
      c.setFixedLengthStreamingMode(body.length);
      try (OutputStream out = c.getOutputStream()) {
        out.write(body);
      }
      if (c.getResponseCode() != 200) throw new IOException("Route unavailable");
      StringBuilder response = new StringBuilder();
      try (Reader reader = new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8)) {
        char[] buffer = new char[4096];
        int n;
        while ((n = reader.read(buffer)) != -1) {
          response.append(buffer, 0, n);
          if (response.length() > 4000000) throw new IOException("Route too large");
        }
      }
      JSONObject reply = new JSONObject(response.toString());
      String seconds = reply.getString("duration");
      return Roads.google(
          reply.getJSONObject("polyline").getString("encodedPolyline"),
          reply.getDouble("distanceMeters") / 1000,
          Double.parseDouble(seconds.replaceFirst("s$", "")));
    } finally {
      c.disconnect();
    }
  }
}
