package in.raasta.roadguide;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

/** Immutable catalogue generated from exactly the same sources as the web edition. */
final class Atlas {
  interface Files {
    InputStream open(String path) throws IOException;
  }

  private static final Pattern DIACRITICS = Pattern.compile("[\u0300-\u036f]");
  private static final Pattern SPACES = Pattern.compile("[-.’', ]+");
  static final Pattern ROUTE = Pattern.compile("(?i)\\s+(?:to|से|–|—|-)\\s+|\\s*(?:→|->|⇒)\\s*");

  static String normal(String s) {
    String v = Normalizer.normalize(s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD);
    return SPACES.matcher(DIACRITICS.matcher(v).replaceAll("").trim()).replaceAll(" ");
  }

  static class Point {
    final double lat, lon;

    Point(double lat, double lon) {
      this.lat = lat;
      this.lon = lon;
    }

    double distance(Point p) {
      return 111.195
          * Math.hypot(lat - p.lat, (lon - p.lon) * Math.cos(Math.toRadians((lat + p.lat) / 2)));
    }

    String coords() {
      return lat + "," + lon;
    }
  }

  static final class City extends Point {
    final String id, name, state;
    final boolean large, primary, full;
    final int node;
    final String[] terms;

    City(String[] row) {
      super(Double.parseDouble(row[3]), Double.parseDouble(row[4]));
      id = row[0];
      name = row[1];
      state = row[2];
      node = Integer.parseInt(row[5]);
      large = "1".equals(row[6]);
      primary = "1".equals(row[7]);
      full = "1".equals(row[8]);
      terms = Arrays.copyOfRange(row, 9, row.length);
    }

    int score(String query) {
      int best = 0;
      for (String term : terms) {
        if (term.equals(query)) {
          best = 50;
          break;
        }
        if (term.startsWith(query)) best = 30;
        else if (best < 30 && term.contains(query)) {
          best = Math.max(best, term.contains(" " + query) ? 16 : 7);
        }
      }
      return best == 0 ? 0 : best + (full ? 5 : 0) + (large ? 2 : 0);
    }
  }

  static final class Place extends Point {
    final String id, name, city, address, note, source, publisher, guide, menu;
    final String[] dishes;
    final boolean area, food;
    final int art;

    Place(String[] p) {
      super(Double.parseDouble(p[5]), Double.parseDouble(p[6]));
      id = p[0];
      name = p[1];
      city = p[2];
      address = p[3];
      food = !p[4].isEmpty();
      dishes = food ? p[4].split("\\|") : new String[0];
      note = p[7];
      source = p[8];
      publisher = p[9];
      guide = p[10];
      area = "1".equals(p[11]);
      art = Integer.parseInt(p[12]);
      menu = p[13];
    }
  }

  static final class Feature {
    final City a, b;
    final int art, km, seconds, count;

    Feature(String[] f, Map<String, City> names) {
      a = names.get(f[0]);
      b = names.get(f[1]);
      art = Integer.parseInt(f[2]);
      km = Integer.parseInt(f[3]);
      seconds = Integer.parseInt(f[4]);
      count = Integer.parseInt(f[5]);
    }
  }

  final List<City> cities = new ArrayList<>(), guides = new ArrayList<>();
  final Map<String, City> ids = new HashMap<>(), names = new HashMap<>();
  final Map<String, Place> items = new LinkedHashMap<>();
  final List<Place> eats = new ArrayList<>(), sights = new ArrayList<>();
  final List<Feature> features = new ArrayList<>();
  final List<City[]> alternatives = new ArrayList<>();
  final String endpoint;

  private interface Line {
    void accept(String[] row);
  }

  private static void read(Files files, String filename, Line action) throws IOException {
    try (BufferedReader reader =
        new BufferedReader(new InputStreamReader(files.open(filename), StandardCharsets.UTF_8))) {
      String s;
      while ((s = reader.readLine()) != null) action.accept(s.split("\t", -1));
    }
  }

  Atlas(Files files) throws IOException {
    read(
        files,
        "towns.tsv",
        r -> {
          City t = new City(r);
          cities.add(t);
          ids.put(t.id, t);
          if (t.primary) names.put(t.name, t);
          if (t.full) guides.add(t);
        });
    guides.sort(Comparator.comparing(c -> c.name));
    read(
        files,
        "places.tsv",
        r -> {
          Place p = new Place(r);
          items.put(p.id, p);
          (p.food ? eats : sights).add(p);
        });
    read(
        files,
        "alternatives.tsv",
        r -> {
          City[] row = new City[r.length];
          for (int i = 0; i < r.length; i++) row[i] = names.get(r[i]);
          alternatives.add(row);
        });
    read(files, "popular.tsv", r -> features.add(new Feature(r, names)));
    try (BufferedReader r =
        new BufferedReader(
            new InputStreamReader(files.open("routing.txt"), StandardCharsets.UTF_8))) {
      String target = r.readLine();
      endpoint = target == null ? "" : target;
    }
  }

  List<City> search(String input, boolean guidesOnly) {
    String q = normal(input);
    List<City> results = new ArrayList<>();
    List<City> all = guidesOnly ? guides : cities;
    if (q.isEmpty()) {
      results.addAll(all);
      return results;
    }
    Map<City, Integer> scores = new HashMap<>();
    for (City c : all) {
      int score = c.score(q);
      if (score > 0) {
        scores.put(c, score);
        results.add(c);
      }
    }
    results.sort(
        (a, b) -> {
          int d = scores.get(b) - scores.get(a);
          return d != 0 ? d : a.name.length() - b.name.length();
        });
    return results;
  }

  City exact(String input) {
    String q = normal(input);
    if (q.isEmpty()) return null;
    for (City city : search(input, false)) if (Arrays.asList(city.terms).contains(q)) return city;
    return null;
  }

  List<Place> in(City city, boolean food) {
    List<Place> list = new ArrayList<>();
    if (city.primary)
      for (Place p : food ? eats : sights)
        if (p.city.equals(city.name) && (!food || city.distance(p) < 55)) list.add(p);
    return list;
  }
}
