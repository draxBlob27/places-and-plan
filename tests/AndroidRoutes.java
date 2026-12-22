package in.raasta.roadguide;

import static in.raasta.roadguide.Atlas.*;

import java.io.*;
import java.util.*;

public class AndroidRoutes {
  public static void main(String[] args) throws Exception {
    Atlas.Files files = name -> new FileInputStream(args[0] + "/" + name);
    Atlas data = new Atlas(files);
    Roads graph = new Roads(files.open("india.bin"));
    if (!data.exact("Bangalore").name.equals("Bengaluru")) throw new AssertionError();
    if (!data.exact("New Delhi").name.equals("Delhi")) throw new AssertionError();
    if (!data.exact("Mysore").name.equals("Mysuru")) throw new AssertionError();
    for (Feature f : data.features) {
      Roads.Result trip = graph.route(f.a, f.b);
      if (trip.mainRoads.length + trip.localRoads.length == 0)
        throw new AssertionError("Missing basemap");
      List<Roads.Stop> food = trip.food(f.a, f.b, data.eats);
      int close = 0;
      double last = 0;
      for (Roads.Stop s : food) {
        if (s.off <= 10) close++;
        if (s.along < last) throw new AssertionError("Stop ordering");
        last = s.along;
      }
      if (Math.round(trip.km) != f.km || Math.round(trip.seconds) != f.seconds || close != f.count)
        throw new AssertionError(f.b.name + " native/web route mismatch");
      System.out.println(
          "PASS " + f.a.name + " to " + f.b.name + " " + f.km + " km, " + close + " stops");
    }
    City delhi = data.exact("Delhi"), jaipur = data.exact("Jaipur"), via = data.exact("Behror");
    Roads.Result byTown = graph.route(delhi, jaipur, via);
    if (byTown.km < 240 || byTown.km > 288 || byTown.project(via).off > .001)
      throw new AssertionError("Via route");
    if (byTown.food(delhi, jaipur, data.eats).stream()
        .noneMatch(s -> s.place.name.equals("Old Rao Hotel")))
      throw new AssertionError("Missing highway food");
    System.out.println("PASS via Behror, " + Math.round(byTown.km) + " km");
    City chennai = data.exact("Chennai"), madurai = data.exact("Madurai");
    if (graph.route(chennai, madurai).food(chennai, madurai, data.eats).stream()
        .noneMatch(
            s ->
                s.place.city.equals("Ulundurpettai")
                    && s.off <= 10
                    && s.place.menu.equals("https://thalappakatti.com/")
                    && s.place.source.contains("ulundurpet")))
      throw new AssertionError("Missing branch menu");
    City lucknow = data.exact("Lucknow"),
        varanasi = data.exact("Varanasi"),
        ayodhya = data.exact("Ayodhya");
    Roads.Result original = graph.route(lucknow, varanasi);
    Roads.ViaIdea idea =
        original.viaIdeas(lucknow, varanasi, null, data).stream()
            .filter(v -> v.town == ayodhya)
            .findFirst()
            .orElseThrow(AssertionError::new);
    if (idea.off < 25 || idea.off > 50 || !idea.food.dishes[0].equals("Dahi jalebi"))
      throw new AssertionError("Suggested food town");
    Roads.Result rerouted = graph.route(lucknow, varanasi, idea.town);
    if (rerouted.food(lucknow, varanasi, data.eats).stream()
        .noneMatch(s -> s.place == idea.food && s.off < 10))
      throw new AssertionError("Missing restaurant after accepting a food town");
    if (rerouted.viaIdeas(lucknow, varanasi, ayodhya, data).stream()
        .anyMatch(v -> v.town == ayodhya)) throw new AssertionError("Repeated waypoint");
    System.out.println("PASS branch menus and optional drive via Ayodhya");
    Roads.Result google = Roads.google("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 420, 15000);
    if (google.points.length != 3 || google.progress[2] != 420 || !google.google)
      throw new AssertionError("Polyline");
    for (City city : data.guides)
      if (data.in(city, true).isEmpty() || data.in(city, false).isEmpty())
        throw new AssertionError(city.name);
    System.out.println(
        "PASS " + data.guides.size() + " guides, " + data.eats.size() + " restaurant entries");
  }
}
