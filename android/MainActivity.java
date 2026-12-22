package in.raasta.roadguide;

import static in.raasta.roadguide.Artwork.*;
import static in.raasta.roadguide.Atlas.*;
import static in.raasta.roadguide.Roads.*;

import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.*;
import android.net.Uri;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.*;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

/** Native Android edition. The only persistent state is explicit bookmarks. */
public final class MainActivity extends Ui {
  // One request per process, including across activity recreation.
  private static final CompletableFuture<String> visits =
      CompletableFuture.supplyAsync(MainActivity::countVisit);
  private TextView visitLabel;

  private static String countVisit() {
    java.net.HttpURLConnection conn = null;
    try {
      conn = (java.net.HttpURLConnection)
          new java.net.URL("https://places-and-plan.vercel.app/visits").openConnection();
      conn.setInstanceFollowRedirects(false);
      conn.setConnectTimeout(3500);
      conn.setReadTimeout(4000);
      conn.setRequestMethod("POST");
      conn.setRequestProperty("X-Raasta-Visit", "1");
      conn.setRequestProperty("User-Agent", "Raasta");
      conn.setDoOutput(true);
      conn.setFixedLengthStreamingMode(0);
      conn.getOutputStream().close();
      if (conn.getResponseCode() == 200) {
        try (BufferedReader input = new BufferedReader(new InputStreamReader(
            conn.getInputStream(), StandardCharsets.US_ASCII))) {
          long total = Long.parseLong(input.readLine());
          if (total > 0) return "App + web visits · "
              + java.text.NumberFormat.getIntegerInstance(Locale.forLanguageTag("en-IN")).format(total);
        }
      }
    } catch (IOException | RuntimeException ignored) {
      // Offline trips remain available.
    } finally {
      if (conn != null) conn.disconnect();
    }
    return "App + web visits unavailable";
  }

  private static final int HOME = 0, EXPLORE = 1, SAVED = 2, TRIP = 3, GUIDE = 4;
  private static final String[] TABS = {"On the way", "Where to eat", "What to see"};
  private final ExecutorService worker = Executors.newSingleThreadExecutor();
  private final ArrayDeque<Page> history = new ArrayDeque<>();
  private final Set<String> saved = new LinkedHashSet<>();
  private SharedPreferences preferences;
  private Atlas atlas;
  private RouteService routing;
  private Page page = new Page(HOME);
  private LinearLayout body, header;
  private ScrollView scroll;
  private boolean closed;

  private static final class Page {
    final int kind;
    int scroll, tab, radius = 10, left;
    String search = "";
    City a, b, via;
    Result route;
    List<Stop> food = Collections.emptyList();
    List<ViaIdea> ideas = Collections.emptyList();
    Set<String> picked = new LinkedHashSet<>();
    boolean loading, failed;

    Page(int kind) {
      this.kind = kind;
    }

    String key() {
      return tripId(a, b, via);
    }
  }

  private static String tripId(City a, City b, City via) {
    return "trip:" + a.id + ":" + b.id + (via == null ? "" : ":" + via.id);
  }

  private static String time(double seconds) {
    int minutes = Math.max(5, (int) Math.round(seconds / 300) * 5);
    return (minutes >= 60 ? minutes / 60 + " hr " : "")
        + (minutes % 60 > 0 ? minutes % 60 + " min" : "");
  }

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    visits.thenAccept(label -> runOnUiThread(() -> {
      if (visitLabel != null && !isDestroyed()) visitLabel.setText(label);
    }));
    LinearLayout intro = col();
    intro.setGravity(Gravity.CENTER);
    add(intro, icon("brand", 0), 61, 68);
    gap(intro, 8);
    add(intro, text("Raasta", 34, art.brand, INK), WRAP, WRAP);
    gap(intro, 15);
    add(intro, copy("Opening the road guide…", 14), WRAP, WRAP);
    setPage(intro);
    preferences = getSharedPreferences("bookmarks", MODE_PRIVATE);
    routing = new RouteService(getAssets()::open);
    worker.execute(
        () -> {
          try {
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
            Atlas loaded = new Atlas(getAssets()::open);
            // Decode the image sheets off the UI thread, before any trip can be opened.
            for (String name :
                new String[] {
                  "ghats", "posters", "coasts", "food", "snacks", "specials", "sights"
                }) {
              art.image(name + ".webp");
            }
            Set<String> favorites = preferences.getStringSet("saved", Collections.emptySet());
            runOnUiThread(
                () -> {
                  if (closed) return;
                  atlas = loaded;
                  for (String key : favorites) {
                    if (atlas.items.containsKey(key) || validTrip(key)) saved.add(key);
                  }
                  render();
                });
          } catch (Exception badAssets) {
            runOnUiThread(
                () -> {
                  if (!closed)
                    put(
                        intro,
                        center(copy("The guide could not open. Reinstall the complete APK.", 16)));
                });
          }
        });
  }

  private boolean validTrip(String key) {
    String[] p = key.split(":");
    return (p.length == 3 || p.length == 4)
        && p[0].equals("trip")
        && atlas.ids.containsKey(p[1])
        && atlas.ids.containsKey(p[2])
        && !p[1].equals(p[2])
        && (p.length == 3
            || (atlas.ids.containsKey(p[3]) && !p[3].equals(p[1]) && !p[3].equals(p[2])));
  }

  @Override
  public void onDestroy() {
    closed = true;
    close();
    worker.shutdownNow();
    super.onDestroy();
  }

  @Override
  public void onConfigurationChanged(Configuration config) {
    super.onConfigurationChanged(config);
    resize();
    close();
    if (atlas != null) {
      page.scroll = scroll.getScrollY();
      render();
    }
  }

  @Override
  public void onBackPressed() {
    if (dialog != null) {
      close();
      return;
    }
    if (history.isEmpty()) {
      finish();
      return;
    }
    page = history.pop();
    render();
  }

  private void navigate(Page next) {
    close();
    page.scroll = scroll.getScrollY();
    if (next.kind == HOME) history.clear();
    else if (next.kind != page.kind || next.kind == GUIDE || next.kind == TRIP) {
      if (history.size() >= 14) history.removeLast();
      history.push(page);
    }
    page = next;
    render();
  }

  private void redraw() {
    page.scroll = scroll.getScrollY();
    render();
  }

  private void render() {
    LinearLayout frame = col();
    setPage(frame);
    scroll = new ScrollView(this);
    scroll.setVerticalScrollBarEnabled(false);
    scroll.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
    frame.addView(scroll, new LinearLayout.LayoutParams(MATCH, MATCH));
    LinearLayout column = col();
    scroll.addView(column);
    header = add(column, row(), MATCH, 65);
    inset(header, side - 4, 0, side - 5, 0);
    nav();
    body = put(column, col());
    if (page.kind == HOME) home();
    else {
      inset(body, side, 12, side, 8);
      if (page.kind == EXPLORE) explore();
      else if (page.kind == SAVED) savedPage();
      else result();
    }
    gap(column, 28);
    divider(column);
    LinearLayout footer = put(column, pad(col(), side, 11));
    visitLabel = copy(visits.getNow("App + web visits · …"), 14);
    visitLabel.setGravity(Gravity.CENTER);
    add(footer, visitLabel, MATCH, 36);
    LinearLayout line = put(footer, row());
    flex(line, link("Explore India", "Compass", () -> navigate(new Page(EXPLORE))));
    add(line, link("Sources & privacy", "BookOpen", this::about), WRAP, WRAP);
    put(
        footer,
        tap(
            pad(copy("Roads © OpenStreetMap contributors · ODbL", 12), 0, 9),
            "OpenStreetMap contributors",
            () -> open("https://www.openstreetmap.org/copyright")));
    ScrollView target = scroll;
    int y = page.scroll;
    if (y > 0) target.post(() -> target.scrollTo(0, y));
  }

  private void nav() {
    header.removeAllViews();
    LinearLayout logo = flex(header, row());
    symbol(logo, "brand", 32, 0);
    gap(logo, 4);
    TextView name = add(logo, text("Raasta", width < 365 ? 25 : 29, art.brand, INK), WRAP, WRAP);
    name.setLetterSpacing(-.068f);
    tap(logo, "Raasta home", () -> navigate(new Page(HOME)));
    LinearLayout favorites =
        add(header, pad(rounded(row(), PAPER, 30, 0xffc4d1c3), 13, 0), WRAP, 40);
    symbol(favorites, "Heart", 17, INK);
    gap(favorites, 7);
    add(favorites, label("Saved" + (saved.isEmpty() ? "" : " " + saved.size()), 14), WRAP, WRAP);
    tap(favorites, "Saved", () -> navigate(new Page(SAVED)));
    gap(header, 7);
    add(header, tap(pad(icon("Menu", INK), 10, 10), "Menu", this::menu), 43, 43);
  }

  private void menu() {
    LinearLayout list = col();
    String[] names = {"Plan a trip", "Explore", "Saved", "How it works"};
    String[] icons = {"Route", "Compass", "Heart", "BookOpen"};
    for (int k = 0; k < names.length; k++) {
      final int action = k;
      LinearLayout item = add(list, row(), MATCH, 58);
      symbol(item, icons[k], 22, INK);
      gap(item, 14);
      flex(item, label(names[k], 17));
      symbol(item, "ChevronRight", 19, INK);
      tap(
          item,
          names[k],
          () -> {
            if (action == 3) about();
            else navigate(new Page(action));
          });
      divider(list);
    }
    popup("Raasta", list, false);
  }

  private ImageView heart(String key, String name) {
    boolean on = saved.contains(key);
    ImageView v =
        rounded(pad(icon(on ? "Saved" : "Heart", on ? RUST : INK), 10, 10), WHITE, 30, LINE);
    return tap(
        v,
        (on ? "Unsave " : "Save ") + name,
        () -> {
          if (!saved.add(key)) saved.remove(key);
          SharedPreferences.Editor edit = preferences.edit();
          if (!saved.contains(key)) edit.remove("stops:" + key);
          else if (page.kind == TRIP && page.key().equals(key))
            edit.putStringSet("stops:" + key, new HashSet<>(page.picked));
          edit.putStringSet("saved", new HashSet<>(saved)).apply();
          message(saved.contains(key) ? "Saved on this device" : "Removed from saved");
          close();
          redraw();
        });
  }

  private void home() {
    int banner = 202 + Math.round(Math.min(width * .524f, 280));
    add(body, art.hero(), MATCH, banner);
    LinearLayout form = rounded(pad(col(), 14, 14), WHITE, 19, LINE);
    form.setElevation(dp(4));
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(MATCH, WRAP);
    lp.setMargins(dp(side), -dp(19), dp(side), 0);
    body.addView(form, lp);
    put(form, field(true));
    FrameLayout sep = add(form, new FrameLayout(this), MATCH, 16);
    sep.setClipChildren(false);
    form.setClipChildren(false);
    View line = over(sep, new View(this), MATCH, 1, Gravity.CENTER, 10, 0);
    line.setBackgroundColor(LINE);
    add(form, field(false), MATCH, WRAP);
    // Use a separate overlay so the whole control has a tappable area.
    LinearLayout.LayoutParams first = (LinearLayout.LayoutParams) sep.getLayoutParams();
    first.height = dp(44);
    first.topMargin = first.bottomMargin = -dp(14);
    sep.setElevation(dp(1));
    over(
        sep,
        circle(
            "ArrowUpDown",
            10,
            "Swap cities",
            () -> {
              City city = page.a;
              page.a = page.b;
              page.b = city;
              redraw();
            }),
        39,
        39,
        Gravity.RIGHT | Gravity.CENTER_VERTICAL,
        8,
        0);
    gap(form, 11);
    add(
        form,
        button(
            "Plan my trip",
            "ArrowRight",
            ORANGE,
            () -> {
              if (page.a == null || page.b == null) choose(page.a == null);
              else plan(page.a, page.b);
            }),
        MATCH,
        55);
    gap(body, 30);
    LinearLayout heading = put(body, pad(row(), side, 0));
    flex(heading, title("Popular road trips", width < 355 ? 21 : 25));
    HorizontalScrollView carousel = new HorizontalScrollView(this);
    carousel.setHorizontalScrollBarEnabled(false);
    int w = Math.min(315, Math.round(width * .76f));
    add(
        heading,
        circle("ChevronLeft", 9, "Previous trips", () -> carousel.smoothScrollBy(-dp(w + 14), 0)),
        36,
        36);
    gap(heading, 6);
    add(
        heading,
        circle("ChevronRight", 9, "Next trips", () -> carousel.smoothScrollBy(dp(w + 14), 0)),
        36,
        36);
    gap(body, 15);
    LinearLayout cards = pad(row(), side, 2);
    carousel.addView(cards);
    for (Feature feature : atlas.features) {
      if (cards.getChildCount() > 0) gap(cards, 14);
      add(cards, tripCard(feature.a, feature.b, feature, w, null), w, WRAP);
    }
    put(body, carousel);
    Page current = page;
    carousel.setOnScrollChangeListener((v, x, y, oldX, oldY) -> current.left = x);
    carousel.post(() -> carousel.scrollTo(current.left, 0));
    gap(body, 24);
    LinearLayout src = put(body, pad(row(), side, 6));
    symbol(src, "BookOpen", 23, INK);
    gap(src, 12);
    flex(
        src,
        copy(
            "Hand-picked from TasteAtlas, Condé Nast Traveller India and local tourism boards.",
            14));
    tap(src, "Read our sources", this::about);
  }

  private LinearLayout field(boolean from) {
    City city = from ? page.a : page.b;
    String label = from ? "From" : "To";
    LinearLayout line = pad(row(), 9, 7);
    line.setMinimumHeight(dp(58));
    symbol(line, from ? "CircleDot" : "MapPin", 23, from ? 0xff1e6252 : ORANGE);
    gap(line, 13);
    LinearLayout entry = flex(line, col());
    put(entry, label(label, 13));
    gap(entry, 2);
    put(
        entry,
        single(
            text(
                city != null ? city.name : (from ? "Enter starting city" : "Enter destination"),
                17,
                art.body,
                city == null ? 0xff74837b : INK)));
    if (city != null)
      add(
          line,
          tap(
              pad(icon("X", MUTED), 8, 8),
              "Clear " + label,
              () -> {
                if (from) page.a = null;
                else page.b = null;
                redraw();
              }),
          35,
          35);
    return tap(line, label + (city == null ? "" : ", " + city.name), () -> choose(from));
  }

  private FrameLayout tripCard(City a, City b, Feature feature, int w, City via) {
    FrameLayout card = rounded(new FrameLayout(this), WHITE, 17, LINE);
    LinearLayout content = col();
    card.addView(content, new FrameLayout.LayoutParams(MATCH, WRAP));
    int poster = -1;
    for (Feature f : atlas.features) if (f.b == b) poster = f.art;
    add(content, art.tile(poster, false), MATCH, w / 2);
    LinearLayout info = put(content, pad(col(), 14, 14));
    put(info, title(a.name + "  →  " + b.name, 21));
    gap(info, 9);
    if (via != null) put(info, label("Via " + via.name, 14));
    else if (feature != null) put(info, metrics(feature.km, feature.seconds, feature.count));
    else put(info, label("Plan this trip  →", 14));
    tap(
        content,
        "Plan " + a.name + " to " + b.name + (via == null ? "" : " via " + via.name),
        () -> plan(a, b, via));
    over(
        card,
        heart(tripId(a, b, via), a.name + " to " + b.name),
        39,
        39,
        Gravity.TOP | Gravity.RIGHT,
        11,
        11);
    return card;
  }

  private LinearLayout metrics(int km, int seconds, int stops) {
    LinearLayout stats = row();
    int size = stops < 0 ? 15 : 12;
    symbol(stats, "Route", 16, INK);
    gap(stats, 4);
    add(stats, label(km + " km", size), WRAP, WRAP);
    gap(stats, 13);
    symbol(stats, "Clock3", 16, INK);
    gap(stats, 4);
    add(stats, label(time(seconds).trim(), size), WRAP, WRAP);
    if (stops >= 0) {
      gap(stats, 13);
      symbol(stats, "Utensils", 14, INK);
      gap(stats, 4);
      add(stats, label(stops + " stop" + (stops == 1 ? "" : "s"), size), WRAP, WRAP);
    }
    return stats;
  }

  private void choose(boolean origin) {
    LinearLayout sheet = col(), options = col();
    ScrollView scroller = new ScrollView(this);
    scroller.addView(options);
    TextView small = cap(origin ? "Popular starting points" : "Popular destinations");
    EditText input =
        search(
            origin ? "Starting city or full route" : "Destination or full route",
            q -> {
              scroller.scrollTo(0, 0);
              options.removeAllViews();
              String[] parts = ROUTE.split(q.trim(), -1);
              boolean pair = parts.length == 2;
              City first = pair ? atlas.exact(parts[0]) : null;
              String query = pair ? parts[1] : q;
              if (pair && first == null) {
                small.setText("Check the starting city");
                put(options, pad(copy("Choose a town in India, or try a nearby city.", 15), 0, 16));
                return;
              }
              boolean empty = query.trim().isEmpty();
              small.setText(
                  pair
                      ? "FROM " + first.name.toUpperCase(Locale.ROOT)
                      : empty
                          ? (origin ? "POPULAR STARTING POINTS" : "POPULAR DESTINATIONS")
                          : "MATCHING CITIES");
              List<City> list;
              if (empty) {
                list = new ArrayList<>();
                String[] picks =
                    origin && !pair
                        ? new String[] {
                          "Delhi",
                          "Bengaluru",
                          "Mumbai",
                          "Hyderabad",
                          "Chennai",
                          "Pune",
                          "Kolkata",
                          "Ahmedabad"
                        }
                        : new String[] {
                          "Jaipur",
                          "Goa",
                          "Mysuru",
                          "Pune",
                          "Puducherry",
                          "Agra",
                          "Amritsar",
                          "Kochi"
                        };
                for (String name : picks) {
                  City p = atlas.names.get(name);
                  if (p != null && p != (pair ? first : origin ? page.b : page.a)) list.add(p);
                }
              } else list = atlas.search(query, false);
              for (int i = 0; i < Math.min(list.size(), 12); i++) {
                City city = list.get(i);
                LinearLayout choice = put(options, pad(row(), 2, 11));
                symbol(choice, "MapPin", 18, MUTED);
                gap(choice, 11);
                LinearLayout labels = flex(choice, col());
                put(labels, label(city.name, 16));
                gap(labels, 2);
                put(labels, copy(city.name.equals(city.state) ? "India" : city.state, 13));
                if (city.full) {
                  LinearLayout badge =
                      add(choice, pad(rounded(row(), GREEN, 10, 0), 7, 4), WRAP, WRAP);
                  symbol(badge, "BookOpen", 14, INK);
                  gap(badge, 5);
                  add(badge, label("Guide", 12), WRAP, WRAP);
                }
                tap(
                    choice,
                    city.name + ", " + city.state,
                    () -> {
                      if (pair) {
                        page.a = first;
                        page.b = city;
                      } else if (origin) page.a = city;
                      else page.b = city;
                      close();
                      redraw();
                      if (!pair && (page.a == null || page.b == null)) choose(!origin);
                    });
                divider(options);
              }
              if (list.isEmpty())
                put(
                    options,
                    pad(
                        copy(
                            "No matching city. Try another spelling or a nearby town in India.",
                            15),
                        0,
                        16));
            });
    put(sheet, input);
    gap(sheet, 15);
    put(sheet, small);
    gap(sheet, 4);
    flex(sheet, scroller);
    input.setOnEditorActionListener(
        (v, action, event) -> {
          if (options.getChildCount() > 0) options.getChildAt(0).performClick();
          return true;
        });
    input.setText("");
    popup(origin ? "Starting city" : "Destination", sheet, true);
    input.requestFocus();
    input.post(
        () ->
            ((InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE))
                .showSoftInput(input, InputMethodManager.SHOW_IMPLICIT));
  }

  private void chooseVia() {
    City a = page.a, b = page.b;
    List<City> picks = new ArrayList<>();
    Map<City, ViaIdea> hints = new HashMap<>();
    for (ViaIdea idea : page.ideas) {
      picks.add(idea.town);
      hints.put(idea.town, idea);
    }
    LinearLayout sheet = col(), options = col();
    put(
        sheet,
        copy(
            "Start a new route through a town centre, with room for two food stops."
                + (page.picked.isEmpty() ? "" : " Save your current trip first to keep its stops."),
            14));
    gap(sheet, 15);
    ScrollView scroller = new ScrollView(this);
    scroller.addView(options);
    EditText input =
        search(
            "Search towns and cities",
            query -> {
              options.removeAllViews();
              scroller.scrollTo(0, 0);
              boolean empty = query.trim().isEmpty();
              List<City> matches = empty ? picks : atlas.search(query, false);
              if (empty && !picks.isEmpty()) put(options, pad(cap("Try a route via"), 0, 9));
              int added = 0;
              for (City town : matches) {
                if (town.node == a.node
                    || town.node == b.node
                    || (page.via != null && page.via.node == town.node)) continue;
                LinearLayout choice = put(options, pad(row(), 0, 13));
                LinearLayout names = flex(choice, col());
                put(names, label(town.name, 16));
                gap(names, 2);
                ViaIdea hint = empty ? hints.get(town) : null;
                String detail = town.state;
                if (hint != null) detail += " · " + offsetKm(hint.off) + " in a straight line";
                put(names, copy(detail, 13));
                if (hint != null && hint.food != null) {
                  String meal = hint.food.dishes[0] + " at " + hint.food.name;
                  gap(names, 4);
                  put(names, text(meal, 13, art.medium, RUST));
                  detail += ". " + meal;
                }
                symbol(choice, "ArrowRight", 18, INK);
                tap(choice, "Via " + town.name + ", " + detail, () -> plan(a, b, town));
                divider(options);
                if (++added == 8) break;
              }
              if (!empty && added == 0)
                put(
                    options,
                    pad(copy("Try another town between your start and destination.", 15), 0, 12));
            });
    put(sheet, input);
    if (page.via != null) put(sheet, link("Remove " + page.via.name, "X", () -> plan(a, b)));
    gap(sheet, 10);
    flex(sheet, scroller);
    input.setOnEditorActionListener(
        (v, action, event) -> {
          for (int i = 0; i < options.getChildCount(); i++) {
            View child = options.getChildAt(i);
            if (child.isClickable()) {
              child.performClick();
              break;
            }
          }
          return true;
        });
    input.setText("");
    popup("Drive via a town", sheet, true);
    if (picks.isEmpty()) {
      input.requestFocus();
      input.post(
          () ->
              ((InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE))
                  .showSoftInput(input, InputMethodManager.SHOW_IMPLICIT));
    }
  }

  private void plan(City a, City b) {
    plan(a, b, null);
  }

  private void plan(City a, City b, City via) {
    if (a == null || b == null || a.node == b.node) {
      message("Choose two different cities to plan a drive.");
      return;
    }
    Page next = new Page(TRIP);
    next.a = a;
    next.b = b;
    next.via = via;
    navigate(next);
  }

  private void calculate(Page p) {
    if (p.loading) return;
    p.loading = true;
    Set<String> previous =
        new HashSet<>(preferences.getStringSet("stops:" + p.key(), Collections.emptySet()));
    worker.execute(
        () -> {
          try {
            Result route = routing.calculate(p.a, p.b, p.via, atlas.endpoint);
            List<Stop> food = route.food(p.a, p.b, atlas.eats);
            List<ViaIdea> ideas = route.viaIdeas(p.a, p.b, p.via, atlas);
            runOnUiThread(
                () -> {
                  if (closed) return;
                  p.route = route;
                  p.food = food;
                  p.ideas = ideas;
                  p.loading = false;
                  if (!food.isEmpty()) {
                    p.radius = 25;
                    for (Stop s : food) {
                      if (s.off <= 10) p.radius = 10;
                      if (previous.contains(s.place.id)
                          && p.picked.size() < (p.via == null ? 3 : 2)) p.picked.add(s.place.id);
                    }
                  }
                  if (page == p) {
                    render();
                    if (p.picked.size() < previous.size())
                      message("Some saved stops fall outside this route.");
                  }
                });
          } catch (Exception e) {
            runOnUiThread(
                () -> {
                  p.failed = true;
                  p.loading = false;
                  if (!closed && page == p) render();
                });
          }
        });
  }

  private void guide(City c) {
    Page next = new Page(GUIDE);
    next.b = c;
    next.tab = 1;
    navigate(next);
  }

  private void edit(City a, City b) {
    Page next = new Page(HOME);
    next.a = a;
    next.b = b;
    navigate(next);
    if (a == null) choose(true);
  }

  private void explore() {
    put(body, cap("Destination guides"));
    gap(body, 9);
    put(body, title("Explore India", 36));
    gap(body, 7);
    put(
        body,
        copy("Discover what to eat and see in " + atlas.guides.size() + " destinations.", 15));
    gap(body, 18);
    LinearLayout results = col();
    EditText input =
        search(
            "Search by city or state",
            q -> {
              page.search = q;
              results.removeAllViews();
              List<City> matches = atlas.search(q, true);
              if (matches.isEmpty()) {
                put(results, title("No matching guide yet", 22));
                gap(results, 12);
                put(
                    results,
                    copy(
                        "You can still plan drives between "
                            + atlas.cities.size()
                            + " Indian towns and cities.",
                        15));
                gap(results, 18);
                put(
                    results,
                    button("Plan a trip", "ArrowRight", INK, () -> navigate(new Page(HOME))));
              } else for (City city : matches) guideTile(results, city, false);
            });
    put(body, input);
    gap(body, 20);
    put(body, results);
    input.setText(page.search);
    input.setSelection(page.search.length());
  }

  private void guideTile(LinearLayout p, City city, boolean near) {
    LinearLayout item = put(p, pad(rounded(row(), WHITE, 18, LINE), 18, 16));
    LinearLayout copy = flex(item, col());
    put(copy, cap(city.state));
    gap(copy, 5);
    put(copy, title(city.name, 24));
    gap(copy, 8);
    put(
        copy,
        copy(
            near
                ? Math.round(city.distance(page.b)) + " km away · straight line"
                : atlas.in(city, true).size()
                    + " to eat    ·    "
                    + atlas.in(city, false).size()
                    + " to see",
            14));
    add(item, rounded(pad(icon("ArrowUpRight", INK), 9, 9), GREEN, 22, 0), 39, 39);
    tap(item, "Explore " + city.name, () -> guide(city));
    gap(p, 12);
  }

  private void savedPage() {
    put(body, cap("Only on this device"));
    gap(body, 6);
    LinearLayout heading = put(body, row());
    flex(heading, title("Saved", 38));
    if (saved.isEmpty()) {
      gap(body, 32);
      put(body, title("Save a little inspiration", 24));
      gap(body, 10);
      put(body, copy("Tap the heart on any trip or place to find it here later.", 16));
      gap(body, 20);
      put(body, button("Plan a trip", "ArrowRight", INK, () -> navigate(new Page(HOME))));
      return;
    }
    add(
        heading,
        link(
            "Clear all",
            "Trash2",
            () ->
                new AlertDialog.Builder(this)
                    .setTitle("Clear saved items?")
                    .setMessage(
                        "This removes saved trips, their stops and saved places from this device.")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton(
                        "Clear all",
                        (d, id) -> {
                          saved.clear();
                          preferences.edit().clear().apply();
                          page.scroll = 0;
                          render();
                        })
                    .show()),
        WRAP,
        WRAP);
    boolean headingShown = false;
    for (String key : saved)
      if (validTrip(key)) {
        if (!headingShown) {
          gap(body, 24);
          put(body, title("Road trips", 26));
          gap(body, 14);
          headingShown = true;
        }
        String[] keys = key.split(":");
        City a = atlas.ids.get(keys[1]), b = atlas.ids.get(keys[2]);
        Feature feature = null;
        for (Feature f : atlas.features) if (f.a == a && f.b == b) feature = f;
        put(
            body,
            tripCard(
                a, b, feature, contentWidth(), keys.length == 4 ? atlas.ids.get(keys[3]) : null));
        gap(body, 15);
      }
    headingShown = false;
    for (String key : saved)
      if (atlas.items.containsKey(key)) {
        if (!headingShown) {
          gap(body, 24);
          put(body, title("Places", 26));
          gap(body, 14);
          headingShown = true;
        }
        placeCard(atlas.items.get(key), null);
      }
  }

  private void result() {
    boolean road = page.kind == TRIP;
    City a = page.a, b = page.b;
    LinearLayout back = put(body, row());
    LinearLayout backBtn = flex(back, row());
    symbol(backBtn, "ArrowLeft", 18, INK);
    gap(backBtn, 7);
    add(backBtn, label(road ? "Edit route" : "Back", 14), WRAP, 40);
    tap(
        backBtn,
        road ? "Edit route" : "Back",
        () -> {
          if (road) edit(a, b);
          else onBackPressed();
        });
    if (road) add(back, heart(page.key(), a.name + " to " + b.name), 42, 42);
    else add(back, link("Plan a trip here", "ArrowRight", () -> edit(null, b)), WRAP, WRAP);
    gap(body, 15);
    put(body, title(road ? a.name + "  →  " + b.name : b.name, road ? 30 : 36));
    gap(body, 10);
    if (road && page.route == null) {
      if (page.failed) {
        put(body, copy("We couldn’t find a road connection. Try a nearby town.", 15));
        gap(body, 16);
        put(
            body,
            button(
                "Try again",
                null,
                INK,
                () -> {
                  page.failed = false;
                  render();
                }));
      } else {
        gap(body, 40);
        LinearLayout status = put(body, row());
        status.setGravity(Gravity.CENTER);
        add(status, new ProgressBar(this), 28, 28);
        gap(status, 11);
        add(status, copy("Finding your route…", 16), WRAP, WRAP);
        calculate(page);
      }
      return;
    }
    if (road) {
      put(body, metrics((int) Math.round(page.route.km), (int) Math.round(page.route.seconds), -1));
      gap(body, 8);
      put(
          body,
          copy(
              page.route.google
                  ? "Route from Google Maps"
                  : (atlas.endpoint.isEmpty() ? "" : "Google Maps unavailable · ")
                      + "Offline estimate · OpenStreetMap · No live traffic",
              12));
      gap(body, 3);
      add(
          body,
          link(
              page.via == null ? "Go via a town" : "Via " + page.via.name,
              "ChevronDown",
              this::chooseVia),
          WRAP,
          40);
      gap(body, 8);
      overview();
    } else put(body, copy(b.state + ", India", 16));
    gap(body, 15);
    List<Stop> stops = new ArrayList<>();
    for (Stop s : page.food)
      if (s.off <= page.radius || page.picked.contains(s.place.id)) stops.add(s);
    List<Place> eats = atlas.in(b, true), sights = atlas.in(b, false);
    int[] counts = {stops.size(), eats.size(), sights.size()};
    LinearLayout tabs = put(body, row());
    for (int i = road ? 0 : 1; i < 3; i++) {
      final int tab = i;
      boolean active = page.tab == i;
      LinearLayout cell = flex(tabs, col());
      int size = road ? (width < 375 ? 12 : 13) : 15;
      TextView label = text(TABS[i] + " " + counts[i], size, art.medium, active ? RUST : MUTED);
      label.setGravity(Gravity.CENTER);
      label.setMinHeight(dp(44));
      put(cell, label);
      View rule = add(cell, new View(this), MATCH, 3);
      rule.setBackgroundColor(active ? ORANGE : LINE);
      cell.setSelected(active);
      tap(
          cell,
          TABS[i] + ", " + counts[i],
          () -> {
            page.tab = tab;
            redraw();
          });
    }
    gap(body, 19);
    LinearLayout bar = put(body, row());
    flex(
        bar,
        title(
            page.tab == 0 ? "Food stops" : (page.tab == 1 ? "Eat in " : "Explore ") + b.name, 25));
    if (page.tab == 0) {
      LinearLayout radius = add(bar, pad(rounded(row(), WHITE, 12, LINE), 9, 8), WRAP, WRAP);
      symbol(radius, "SlidersHorizontal", 15, INK);
      gap(radius, 6);
      add(radius, label("Within " + page.radius + " km", 13), WRAP, WRAP);
      gap(radius, 3);
      symbol(radius, "ChevronDown", 14, INK);
      tap(
          radius,
          "Distance from route",
          () -> {
            int[] choices = {5, 10, 25};
            new AlertDialog.Builder(this)
                .setTitle("Distance from route")
                .setItems(
                    new String[] {"Within 5 km", "Within 10 km", "Within 25 km"},
                    (d, which) -> {
                      page.radius = choices[which];
                      redraw();
                    })
                .show();
          });
      if (!stops.isEmpty()) {
        gap(body, 8);
        put(
            body,
            copy(
                "In driving order. Distances from the route are straight-line estimates. Driving"
                    + " detours can be longer.",
                13));
      }
    }
    gap(body, 14);
    if (counts[page.tab] == 0) {
      empty();
      return;
    }
    if (page.tab == 0) for (Stop stop : stops) placeCard(stop.place, stop);
    else for (Place p : page.tab == 1 ? eats : sights) placeCard(p, null);
    gap(body, 2);
    put(
        body,
        copy(
            "Check opening hours, menus and access before visiting. Illustrations represent food"
                + " and sight categories.",
            13));
  }

  private void empty() {
    if (page.tab == 0) {
      put(body, copy("No listed food stops within " + page.radius + " km of this drive.", 16));
      gap(body, 15);
      if (page.food.isEmpty()) {
        for (ViaIdea idea : page.ideas) {
          if (idea.food == null) continue;
          put(
              body,
              copy(
                  "For "
                      + idea.food.dishes[0]
                      + " at "
                      + idea.food.name
                      + ", try driving via "
                      + idea.town.name
                      + ". This can add time to your drive.",
                  15));
          gap(body, 12);
          put(body, button("Explore route options", "Route", WHITE, this::chooseVia));
          gap(body, 8);
          break;
        }
        put(
            body,
            link(
                atlas.in(page.b, true).isEmpty()
                    ? "Browse nearby guides"
                    : "See food in " + page.b.name,
                "ArrowRight",
                () -> {
                  page.tab = 1;
                  redraw();
                }));
      } else
        put(
            body,
            button(
                "Search within 25 km",
                null,
                WHITE,
                () -> {
                  page.radius = 25;
                  redraw();
                }));
    } else {
      put(
          body,
          copy(
              "We haven’t covered this section in "
                  + page.b.name
                  + " yet. Explore these nearby guides.",
              15));
      gap(body, 18);
      List<City> choices = new ArrayList<>(atlas.guides);
      choices.remove(page.b);
      choices.sort(Comparator.comparingDouble(c -> c.distance(page.b)));
      for (City c : choices.subList(0, Math.min(3, choices.size()))) guideTile(body, c, true);
    }
  }

  private void overview() {
    LinearLayout panel = put(body, rounded(col(), WHITE, 18, LINE));
    List<Stop> chosen = new ArrayList<>();
    for (Stop stop : page.food) if (page.picked.contains(stop.place.id)) chosen.add(stop);
    if (page.via != null) {
      chosen.add(page.route.project(page.via));
      chosen.sort(Comparator.comparingDouble(s -> s.along));
    }
    if (!page.route.google)
      add(panel, art.map(page.route, page.a, page.b, chosen, worker), MATCH, 176);
    else {
      int poster = -1;
      for (Feature f : atlas.features) if (f.b == page.b) poster = f.art;
      add(panel, art.tile(poster, false), MATCH, 158);
    }
    LinearLayout info = put(panel, pad(col(), 15, 15));
    LinearLayout label = put(info, row());
    flex(label, title("Your drive", 22));
    add(label, cap(chosen.size() + "/3 stops"), WRAP, WRAP);
    gap(info, 10);
    if (chosen.isEmpty()) put(info, label(page.a.name + "   →   " + page.b.name, 15));
    else {
      put(info, label(page.a.name, 15));
      for (Stop s : chosen) {
        LinearLayout item = put(info, row());
        boolean via = s.place == null;
        String name = via ? page.via.name : s.place.name;
        symbol(item, via ? "Route" : "MapPin", 16, via ? INK : RUST);
        gap(item, 6);
        flex(item, text(name, 15, art.medium, via ? INK : RUST));
        add(
            item,
            tap(
                pad(icon("X", INK), 10, 10),
                "Remove " + name,
                () -> {
                  if (via) plan(page.a, page.b);
                  else toggleStop(s.place);
                }),
            39,
            39);
      }
      put(info, label(page.b.name, 15));
      gap(info, 6);
      put(
          info,
          copy("Time and distance exclude detours. Google Maps recalculates with your stops.", 12));
    }
    gap(info, 13);
    put(info, button("Open in Google Maps", "ArrowUpRight", INK, () -> directions(chosen)));
  }

  private void directions(List<Stop> chosen) {
    Uri.Builder uri =
        Uri.parse("https://www.google.com/maps/dir/")
            .buildUpon()
            .appendQueryParameter("api", "1")
            .appendQueryParameter("origin", page.a.coords())
            .appendQueryParameter("destination", page.b.coords())
            .appendQueryParameter("travelmode", "driving");
    if (!chosen.isEmpty()) {
      ArrayList<String> waypoints = new ArrayList<>();
      for (Stop s : chosen)
        waypoints.add(
            s.place == null ? s.point.coords() : s.place.name + ", " + s.place.address + ", India");
      uri.appendQueryParameter("waypoints", TextUtils.join("|", waypoints));
    }
    open(uri.toString());
  }

  private void viewPlace(Place p) {
    String query = p.name + ", " + (p.food ? p.address : p.city) + ", India";
    open("https://www.google.com/maps/search/?api=1&query=" + Uri.encode(query));
  }

  private void toggleStop(Place p) {
    boolean remove = page.picked.remove(p.id);
    if (!remove) {
      if (page.picked.size() >= (page.via == null ? 3 : 2)) {
        message("Remove a stop before adding another.");
        return;
      }
      page.picked.add(p.id);
    }
    if (saved.contains(page.key()))
      preferences.edit().putStringSet("stops:" + page.key(), new HashSet<>(page.picked)).apply();
    close();
    redraw();
    message(remove ? "Stop removed" : "Added to your Google Maps directions");
  }

  private LinearLayout addButton(Place p) {
    boolean picked = page.picked.contains(p.id);
    return link(picked ? "Added" : "Add stop", picked ? "Check" : "Plus", () -> toggleStop(p));
  }

  private View picture(Place place) {
    if (place.art >= 0) return art.tile(place.art, true);
    boolean park =
        place
            .name
            .toLowerCase(Locale.ROOT)
            .matches(".*(hill|beach|park|garden|lake|peak|forest|valley).*");
    return pad(
        rounded(
            icon(place.food ? "Soup" : park ? "Trees" : "Landmark", INK),
            place.food ? CREAM : GREEN,
            14,
            0),
        15,
        15);
  }

  private String offsetKm(double off) {
    return (off < 1 ? "Under 1" : String.valueOf(Math.round(off))) + " km from route";
  }

  private String offset(Stop stop) {
    return offsetKm(stop.off) + (stop.place.area ? " · area estimate" : "");
  }

  private void placeCard(Place place, Stop stop) {
    boolean picked = page.picked.contains(place.id);
    LinearLayout card = put(body, rounded(col(), WHITE, 18, picked ? 0xff24774d : LINE));
    card.setClipToOutline(true);
    if (stop != null) {
      LinearLayout progress = put(card, pad(row(), 13, 8));
      progress.setBackgroundColor(picked ? GREEN : CREAM);
      symbol(progress, "Milestone", 15, INK);
      gap(progress, 5);
      add(progress, label(Math.round(stop.along) + " km in", 12), WRAP, WRAP);
      gap(progress, 5);
      TextView dist = flex(progress, copy(offset(stop), width < 350 ? 10.5f : 11.5f));
      dist.setGravity(Gravity.END);
    }
    LinearLayout content = put(card, row());
    content.setGravity(Gravity.TOP);
    inset(content, 12, 12, 10, 8);
    LinearLayout hit = flex(content, row());
    hit.setGravity(Gravity.TOP);
    add(hit, picture(place), width < 360 ? 55 : 68, width < 360 ? 55 : 68);
    gap(hit, 11);
    LinearLayout desc = flex(hit, col());
    put(desc, text(place.city + "   ·   " + place.publisher, 11.5f, art.medium, MUTED));
    gap(desc, 5);
    put(desc, title(place.name, 20));
    gap(desc, 5);
    put(
        desc,
        text(
            place.food ? "Try  " + TextUtils.join("  ·  ", place.dishes) : place.note,
            14,
            art.body,
            place.food ? RUST : INK));
    tap(hit, null, () -> details(place, stop));
    gap(content, 4);
    add(content, heart(place.id, place.name), 39, 39);
    LinearLayout actions = put(card, pad(row(), 14, 5));
    flex(actions, link("Details", "ChevronRight", () -> details(place, stop)));
    add(
        actions,
        stop != null
            ? addButton(place)
            : link("View on Maps", "ArrowUpRight", () -> viewPlace(place)),
        WRAP,
        WRAP);
    gap(body, 14);
  }

  private void details(Place place, Stop stop) {
    LinearLayout info = col();
    LinearLayout top = put(info, row());
    add(top, picture(place), 83, 83);
    gap(top, 12);
    LinearLayout venue = flex(top, col());
    put(venue, cap(place.city));
    gap(venue, 6);
    put(venue, label(place.food ? place.address : "Place to visit", 14));
    gap(info, 19);
    if (place.food) {
      put(info, title("What to order", 23));
      gap(info, 8);
      for (String dish : place.dishes) {
        put(info, text(dish, 17, art.medium, RUST));
        gap(info, 6);
      }
    }
    if (!place.note.isEmpty()) {
      gap(info, 8);
      put(info, copy(place.note, 15));
    }
    if (place.area) {
      gap(info, 10);
      put(
          info,
          copy(
              "This location is approximate. Confirm the branch and entrance before driving.", 14));
    }
    if (stop != null) {
      gap(info, 10);
      put(
          info,
          copy(
              Math.round(stop.along)
                  + " km into the drive · "
                  + offset(stop)
                  + ". Check the nearest exit. Driving distance may be longer.",
              14));
    }
    gap(info, 17);
    divider(info);
    gap(info, 13);
    put(info, cap("Source"));
    put(info, link(place.publisher, "ArrowUpRight", () -> open(place.source)));
    if (!place.guide.isEmpty())
      put(info, link("Regional restaurant list", "ArrowUpRight", () -> open(place.guide)));
    if (!place.menu.isEmpty())
      put(info, link("Official menu", "ArrowUpRight", () -> open(place.menu)));
    gap(info, 14);
    LinearLayout actions = put(info, row());
    flex(actions, button("View on Maps", "ArrowUpRight", INK, () -> viewPlace(place)));
    gap(actions, 10);
    add(actions, heart(place.id, place.name), 44, 44);
    if (stop != null) {
      gap(info, 10);
      put(info, addButton(place));
    }
    popup(place.name, info, false);
  }

  private void section(LinearLayout info, String heading, String text) {
    gap(info, 12);
    put(info, title(heading, 21));
    gap(info, 7);
    put(info, copy(text, 15));
    gap(info, 8);
  }

  private void about() {
    LinearLayout info = col();
    section(
        info,
        "Choose your drive",
        "Pick two towns or type a route like “Delhi to Jaipur”. A guide label means we have both"
            + " food and sights for the destination.");
    String mode =
        atlas.endpoint.isEmpty()
            ? "This edition works entirely on your device. Open Google Maps to get live directions."
            : "We send the coordinates of your chosen towns through the route server to Google Maps"
                + " for directions. If the service is unavailable, we plan offline.";
    put(
        info,
        copy(
            mode
                + " Offline estimates use major roads and typical speeds between city centres. They"
                + " exclude traffic, closures and turn restrictions.",
            15));
    section(
        info,
        "Follow the food",
        "Choose up to three stops to open in Google Maps. Distances from the route use straight"
            + " lines, sometimes to the locality. Exits, road access and hours can change.");
    section(
        info,
        "Read the sources",
        "Our December 2026 guide pairs food and sights in "
            + atlas.guides.size()
            + " destinations. It includes "
            + atlas.eats.size()
            + " food stops and "
            + atlas.sights.size()
            + " sights. Restaurant picks come from TasteAtlas, Condé Nast Traveller India,"
            + " Incredible India, state tourism guides and the venues. Sights come from UNESCO,"
            + " tourism departments and the places themselves. Find the source in each entry."
            + " Illustrations represent food and sight categories.");
    section(
        info,
        "Your trip is yours",
        "Online launches add to a shared app and web total without sending a visitor ID or trip details. No sign-in, GPS, AI or search logs. Only saved trips, their selected"
            + " stops and bookmarked places stay on your device. Use Clear all in Saved to remove"
            + " them. External links have separate privacy practices. Opening Google Maps shares"
            + " your chosen places with Google.");
    put(
        info,
        link(
            "Google Privacy Policy",
            "ArrowUpRight",
            () -> open("https://policies.google.com/privacy")));
    put(
        info,
        link(
            "Google Maps terms",
            "ArrowUpRight",
            () -> open("https://maps.google.com/help/terms_maps/")));
    put(info, copy("Roads © OpenStreetMap contributors, via Geofabrik.", 13));
    put(
        info,
        link(
            "Open Database Licence",
            "ArrowUpRight",
            () -> open("https://opendatacommons.org/licenses/odbl/1-0/")));
    put(info, link("Credits and licences", "BookOpen", this::credits));
    popup("How it works", info, false);
  }

  private void credits() {
    try (BufferedReader reader =
        new BufferedReader(
            new InputStreamReader(getAssets().open("notices.txt"), StandardCharsets.UTF_8))) {
      StringBuilder contents = new StringBuilder();
      String line;
      while ((line = reader.readLine()) != null) contents.append(line).append('\n');
      LinearLayout info = col();
      TextView text = copy(contents.toString(), 14);
      text.setTextIsSelectable(true);
      put(info, text);
      popup("Credits and licences", info, false);
    } catch (IOException missing) {
      message("The licence file could not be read.");
    }
  }
}
