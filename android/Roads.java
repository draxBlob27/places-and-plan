package in.raasta.roadguide;

import static in.raasta.roadguide.Atlas.*;

import java.io.*;
import java.util.*;

/** The native counterpart of web/roads.js. No Android dependencies or network access. */
final class Roads {
  private final int[] y, x, first, next, metres, seconds;

  private static final class Reader {
    final byte[] data;
    int at;

    Reader(InputStream source) throws IOException {
      try (InputStream input = source;
          ByteArrayOutputStream out = new ByteArrayOutputStream(4194304)) {
        byte[] buffer = new byte[32768];
        int n;
        while ((n = input.read(buffer)) != -1) out.write(buffer, 0, n);
        data = out.toByteArray();
      }
      if (data.length < 5 || data[0] != 'R' || data[1] != 'S' || data[2] != '1')
        throw new IOException("Road format");
      at = 3;
    }

    int read() throws IOException {
      int value = 0;
      for (int shift = 0; shift < 32 && at < data.length; shift += 7) {
        int c = data[at++] & 255;
        value |= (c & 127) << shift;
        if (c < 128) return value;
      }
      throw new IOException("Road file truncated");
    }

    int delta() throws IOException {
      int n = read();
      return (n >>> 1) ^ -(n & 1);
    }
  }

  Roads(InputStream input) throws IOException {
    Reader r = new Reader(input);
    int n = r.read(), m = r.read();
    if (n < 1 || n > r.data.length || m < 1 || m > r.data.length)
      throw new IOException("Road size");
    y = new int[n];
    x = new int[n];
    first = new int[n + 1];
    next = new int[m];
    metres = new int[m];
    seconds = new int[m];
    int lat = 0, lon = 0, edge = 0;
    for (int i = 0; i < n; i++) {
      y[i] = lat += r.delta();
      x[i] = lon += r.delta();
      first[i] = edge;
      int stop = edge + r.read();
      if (stop < edge || stop > m) throw new IOException("Bad road link");
      while (edge < stop) {
        next[edge] = i + r.delta();
        metres[edge] = r.read();
        seconds[edge] = r.read();
        if (next[edge] < 0 || next[edge] >= n || metres[edge] <= 0 || seconds[edge] <= 0)
          throw new IOException("Bad road link");
        edge++;
      }
    }
    first[n] = edge;
    if (edge != m || r.at != r.data.length) throw new IOException("Road file incomplete");
  }

  static final class Result {
    final Point[] points;
    final double[] progress;
    final double km, seconds;
    final boolean google;
    private double minLat = 90, minLon = 180, maxLat = -90, maxLon = -180;
    // Flat coordinate pairs are prepared on the route thread, then projected
    // once per layout. Google Maps results never receive an offline basemap.
    float[] mainRoads = new float[0], localRoads = new float[0];

    Result(Point[] points, double[] progress, double km, double seconds, boolean google) {
      this.points = points;
      this.progress = progress;
      this.km = km;
      this.seconds = seconds;
      this.google = google;
      for (Point p : points) {
        minLat = Math.min(minLat, p.lat);
        maxLat = Math.max(maxLat, p.lat);
        minLon = Math.min(minLon, p.lon);
        maxLon = Math.max(maxLon, p.lon);
      }
    }

    // Cheap bounding box before full segment projection, valid at Indian latitudes.
    private boolean nearby(Point p, double range) {
      return p.lat >= minLat - range / 110
          && p.lat <= maxLat + range / 110
          && p.lon >= minLon - range / 85
          && p.lon <= maxLon + range / 85;
    }

    List<Stop> food(City a, City b, List<Place> places) {
      double buffer = Math.min(7, km * .12);
      List<Stop> stops = new ArrayList<>();
      for (Place p : places) {
        if ((p.city.equals(a.name) && a.primary) || (p.city.equals(b.name) && b.primary)) continue;
        if (!nearby(p, 25)) continue;
        Stop s = project(p);
        if (s.off <= 25 && s.along >= buffer && s.along <= km - buffer) stops.add(s);
      }
      stops.sort(Comparator.comparingDouble(s -> s.along));
      return stops;
    }

    // Keep editorial suggestions first. Other journeys use the closest towns
    // with food near their centres. No extra routing requests are made.
    List<ViaIdea> viaIdeas(City a, City b, City via, Atlas atlas) {
      Map<City, Place> venues = new LinkedHashMap<>();
      for (Place food : atlas.eats) {
        City town = atlas.names.get(food.city);
        if (town == null
            || town.node == a.node
            || town.node == b.node
            || (via != null && town.node == via.node)) continue;
        if (!venues.containsKey(town) && town.distance(food) <= 8) venues.put(town, food);
      }
      List<ViaIdea> picks = new ArrayList<>();
      for (City[] row : atlas.alternatives) {
        if ((row[0] == a && row[1] == b) || (row[0] == b && row[1] == a)) {
          for (int i = 2; i < row.length; i++) {
            City town = row[i];
            if (town.node != a.node
                && town.node != b.node
                && (via == null || town.node != via.node))
              picks.add(new ViaIdea(town, venues.get(town), project(town).off));
          }
          if (!picks.isEmpty()) return picks;
        }
      }
      double endMargin = Math.min(18, km * .2), range = Math.min(70, km * .28);
      for (City town : venues.keySet()) {
        if (!nearby(town, range)) continue;
        Stop loc = project(town);
        if (loc.off <= range && loc.along >= endMargin && loc.along <= km - endMargin)
          picks.add(new ViaIdea(town, venues.get(town), loc.off));
      }
      picks.sort(Comparator.comparingDouble(p -> p.off));
      return new ArrayList<>(picks.subList(0, Math.min(3, picks.size())));
    }

    Stop project(Point place) {
      double scale = Math.cos(Math.toRadians(place.lat)),
          best = Double.POSITIVE_INFINITY,
          along = 0;
      double ax = (points[0].lon - place.lon) * scale, ay = points[0].lat - place.lat;
      for (int i = 1; i < points.length; i++) {
        double bx = (points[i].lon - place.lon) * scale, by = points[i].lat - place.lat;
        double dx = bx - ax, dy = by - ay, denom = dx * dx + dy * dy;
        double t = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (denom == 0 ? 1 : denom)));
        double rx = ax + dx * t, ry = ay + dy * t, d = rx * rx + ry * ry;
        if (d < best) {
          best = d;
          along = progress[i - 1] + (progress[i] - progress[i - 1]) * t;
        }
        ax = bx;
        ay = by;
      }
      return new Stop(place, along, Math.sqrt(best) * 111.195);
    }
  }

  static final class ViaIdea {
    final City town;
    final Place food;
    final double off;

    ViaIdea(City town, Place food, double off) {
      this.town = town;
      this.food = food;
      this.off = off;
    }
  }

  static final class Stop {
    final Place place;
    final Point point;
    final double along, off;

    Stop(Point p, double a, double d) {
      point = p;
      place = p instanceof Place ? (Place) p : null;
      along = a;
      off = d;
    }
  }

  private static final class Step implements Comparable<Step> {
    final int id;
    final double cost;

    Step(int id, double cost) {
      this.id = id;
      this.cost = cost;
    }

    public int compareTo(Step other) {
      return Double.compare(cost, other.cost);
    }
  }

  private Point point(int node) {
    return new Point(y[node] / 1e5, x[node] / 1e5);
  }

  private static final class Lines {
    int count;
    float[] values = new float[1024];

    void add(int lat, int lon, int nextLat, int nextLon) {
      if (count == values.length) values = Arrays.copyOf(values, values.length * 2);
      values[count++] = lon / 1e5f;
      values[count++] = lat / 1e5f;
      values[count++] = nextLon / 1e5f;
      values[count++] = nextLat / 1e5f;
    }

    float[] finish() {
      return Arrays.copyOf(values, count);
    }
  }

  private void background(Result trip) {
    double west = 180, east = -180, south = 90, north = -90;
    for (Point p : trip.points) {
      west = Math.min(west, p.lon);
      east = Math.max(east, p.lon);
      south = Math.min(south, p.lat);
      north = Math.max(north, p.lat);
    }
    double lat = (south + north) / 2, lon = (west + east) / 2, cos = Math.cos(Math.toRadians(lat));
    double span = Math.max(.08, Math.max(north - south, (east - west) * cos / 2.3));
    // Avoid flooding small overviews of long journeys with minor streets.
    double minSpeed = span > 6 ? 74 : span > 3 ? 64 : span > 1.35 ? 55 : span > .7 ? 45 : 34;
    int midY = (int) (lat * 1e5), midX = (int) (lon * 1e5);
    int boundX = (int) ((span * 2.8 + .2) * 1e5 / cos), boundY = (int) ((span * 1.17 + .2) * 1e5);
    Lines main = new Lines(), local = new Lines();
    for (int i = 0; i < y.length; i++) {
      if (Math.abs(y[i] - midY) > boundY || Math.abs(x[i] - midX) > boundX) continue;
      for (int j = first[i]; j < first[i + 1]; j++) {
        double speed = metres[j] * 3.6 / seconds[j];
        if (speed < minSpeed) continue;
        int k = next[j];
        // Two-way links need only one stroke.
        if (k < i) {
          boolean reverse = false;
          for (int e = first[k]; e < first[k + 1]; e++)
            if (next[e] == i) {
              reverse = true;
              break;
            }
          if (reverse) continue;
        }
        (speed >= 65 ? main : local).add(y[i], x[i], y[k], x[k]);
      }
    }
    trip.mainRoads = main.finish();
    trip.localRoads = local.finish();
  }

  Result route(City a, City b) throws IOException {
    return route(a, b, null);
  }

  Result route(City a, City b, City via) throws IOException {
    Result result;
    if (via == null) result = leg(a, b);
    else {
      Result one = leg(a, via), two = leg(via, b);
      int joint = one.points.length - 1, n = joint + two.points.length;
      Point[] points = Arrays.copyOf(one.points, n);
      double[] progress = Arrays.copyOf(one.progress, n);
      for (int i = 1; i < two.points.length; i++) {
        points[joint + i] = two.points[i];
        progress[joint + i] = one.km + two.progress[i];
      }
      result = new Result(points, progress, one.km + two.km, one.seconds + two.seconds, false);
    }
    background(result);
    return result;
  }

  private Result leg(City a, City b) throws IOException {
    int n = y.length, start = a.node, end = b.node;
    if (start < 0 || start >= n || end < 0 || end >= n || start == end)
      throw new IOException("Unknown endpoint");
    double[] time = new double[n], km = new double[n];
    int[] prev = new int[n];
    boolean[] seen = new boolean[n];
    Arrays.fill(time, Double.POSITIVE_INFINITY);
    Arrays.fill(prev, -1);
    PriorityQueue<Step> queue = new PriorityQueue<>();
    km[start] = a.distance(point(start));
    time[start] = km[start] * 144;
    queue.add(new Step(start, 0));
    while (!queue.isEmpty()) {
      int u = queue.poll().id;
      if (seen[u]) continue;
      seen[u] = true;
      if (u == end) break;
      for (int e = first[u]; e < first[u + 1]; e++) {
        int v = next[e];
        if (seen[v]) continue;
        double cost = time[u] + seconds[e] + (metres[e] < 220 ? 1 : 0);
        if (cost >= time[v]) continue;
        time[v] = cost;
        prev[v] = u;
        km[v] = km[u] + metres[e] / 1000.0;
        double dx = (x[v] - x[end]) * .78, dy = y[v] - y[end];
        queue.add(new Step(v, cost + Math.sqrt(dx * dx + dy * dy) * .039));
      }
    }
    if (!seen[end]) throw new IOException("No road connection");
    int count = 2;
    for (int j = end; j != -1; j = prev[j]) count++;
    Point[] points = new Point[count];
    double[] progress = new double[count];
    double finish = point(end).distance(b), length = km[end] + finish;
    points[0] = a;
    points[count - 1] = b;
    progress[count - 1] = length;
    for (int j = end, k = count - 2; j != -1; j = prev[j], k--) {
      points[k] = point(j);
      progress[k] = km[j];
    }
    return new Result(
        points, progress, length, time[end] + finish * 144 + Math.min(length * 42, 1200), false);
  }

  static Result google(String encoded, double km, double seconds) throws IOException {
    int lat = 0, lon = 0, value = 0, shift = 0;
    boolean readingLat = true;
    List<Point> points = new ArrayList<>();
    for (int i = 0; i < encoded.length(); i++) {
      int c = encoded.charAt(i) - 63;
      if (c < 0 || c > 63 || shift > 30) throw new IOException("Invalid polyline");
      value |= (c & 31) << shift;
      if (c >= 32) {
        shift += 5;
        continue;
      }
      int delta = (value >>> 1) ^ -(value & 1);
      if (readingLat) lat += delta;
      else {
        lon += delta;
        if (Math.abs((long) lat) > 9000000 || Math.abs((long) lon) > 18000000)
          throw new IOException("Invalid route");
        points.add(new Point(lat / 1e5, lon / 1e5));
      }
      readingLat = !readingLat;
      value = 0;
      shift = 0;
    }
    if (points.size() < 2
        || !readingLat
        || shift != 0
        || !Double.isFinite(km)
        || !Double.isFinite(seconds)
        || km <= 0
        || seconds <= 0) throw new IOException("Invalid route");
    double[] d = new double[points.size()];
    for (int i = 1; i < d.length; i++) d[i] = d[i - 1] + points.get(i - 1).distance(points.get(i));
    double total = d[d.length - 1];
    if (total == 0) throw new IOException("Empty route");
    for (int i = 1; i < d.length; i++) d[i] = d[i] * km / total;
    d[d.length - 1] = km;
    return new Result(points.toArray(new Point[0]), d, km, seconds, true);
  }
}
