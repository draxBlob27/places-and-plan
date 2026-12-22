package in.raasta.roadguide;

import static in.raasta.roadguide.Atlas.City;
import static in.raasta.roadguide.Atlas.Point;

import android.content.Context;
import android.content.res.AssetManager;
import android.graphics.*;
import android.view.View;
import android.widget.ImageView;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Executor;

/** All illustrations, type and icons are bundled. Images are decoded once per activity. */
final class Artwork {
  final Context context;
  private final AssetManager assets;
  private final Map<String, Bitmap> images = new HashMap<>();
  final Typeface body, medium, serif, italic, brand;
  private final float density;
  static final int INK = 0xff153c32,
      RUST = 0xffbc411b,
      ORANGE = 0xffd4491a,
      MUTED = 0xff596f65,
      PAPER = 0xfffffbf3,
      CREAM = 0xfff5efdf,
      LINE = 0xffe5dece,
      WHITE = 0xfffffefa,
      GREEN = 0xffeaf1e6;

  Artwork(Context c) {
    context = c;
    assets = c.getAssets();
    density = c.getResources().getDisplayMetrics().density;
    body = font("body");
    medium = font("medium");
    serif = font("serif");
    italic = font("italic");
    brand = font("brand");
  }

  private Typeface font(String name) {
    return Typeface.createFromAsset(assets, "fonts/" + name + ".ttf");
  }

  int dp(float n) {
    return Math.round(n * density);
  }

  synchronized Bitmap image(String name) {
    Bitmap bitmap = images.get(name);
    if (bitmap == null) {
      try (InputStream in = assets.open(name)) {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inScaled = false;
        if (name.equals("food.webp")
            || name.equals("snacks.webp")
            || name.equals("specials.webp")
            || name.equals("sights.webp")) options.inSampleSize = 2;
        bitmap = BitmapFactory.decodeStream(in, null, options);
        images.put(name, bitmap);
      } catch (IOException e) {
        throw new IllegalStateException("Missing artwork", e);
      }
    }
    return bitmap;
  }

  ImageView icon(String name, int color) {
    ImageView view = new ImageView(context);
    view.setImageBitmap(image("icons/" + name + ".png"));
    view.setScaleType(ImageView.ScaleType.FIT_CENTER);
    if (color != 0) view.setColorFilter(color, PorterDuff.Mode.SRC_IN);
    view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    return view;
  }

  View tile(int index, boolean dish) {
    String file =
        dish
            ? (index < 16 ? "food" : index < 32 ? "snacks" : index < 48 ? "specials" : "sights")
            : (index < 0 ? "ghats" : index < 4 ? "posters" : "coasts");
    Bitmap bitmap = image(file + ".webp");
    int dim = dish ? 4 : 2, w = bitmap.getWidth() / dim, h = bitmap.getHeight() / dim;
    int x = (index % dim) * w, y = (index / dim % dim) * h;
    Rect src =
        index < 0
            ? new Rect(bitmap.getWidth() / 3, 0, bitmap.getWidth(), bitmap.getHeight())
            : new Rect(x + 2, y + 2, x + w - 2, y + h - 2);
    return new View(context) {
      final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);

      @Override
      protected void onDraw(Canvas c) {
        float width = getWidth(), height = getHeight(), r = dp(dish ? 13 : 16);
        Path path = new Path();
        path.addRoundRect(0, 0, width, height + (dish ? 0 : r), r, r, Path.Direction.CW);
        c.clipPath(path);
        float scale = Math.max(width / src.width(), height / src.height());
        float w = src.width() * scale, h = src.height() * scale;
        c.drawBitmap(
            bitmap,
            src,
            new RectF((width - w) / 2, (height - h) / 2, (width + w) / 2, (height + h) / 2),
            paint);
      }
    };
  }

  View hero() {
    Bitmap poster = image("ghats.webp");
    View hero =
        new View(context) {
          final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);

          private void write(
              Canvas c,
              String text,
              float centre,
              float baseline,
              float size,
              Typeface font,
              float tracking,
              int color) {
            paint.setTextSize(dp(size));
            paint.setColor(color);
            paint.setTypeface(font);
            paint.setLetterSpacing(tracking);
            paint.setTextAlign(Paint.Align.CENTER);
            c.drawText(text, centre, dp(baseline), paint);
          }

          @Override
          protected void onDraw(Canvas c) {
            float w = getWidth(),
                h = getHeight(),
                centre = w / 2,
                height = h - dp(202),
                width = height * 3;
            float textWidth = Math.min(w / density, 440);
            int base = 0xffffe7bd;
            c.drawColor(base);
            paint.setColor(0xffffffff);
            c.drawBitmap(
                poster,
                new Rect(
                    0,
                    0,
                    Math.round(poster.getWidth() * .23f),
                    Math.round(poster.getHeight() * .52f)),
                new RectF(0, 0, w, dp(242)),
                paint);
            c.drawBitmap(poster, null, new RectF(w - width, h - height, w, h), paint);
            paint.setShader(
                new LinearGradient(
                    0,
                    dp(100),
                    0,
                    dp(264),
                    new int[] {0, base, base, 0},
                    new float[] {0, .59f, .65f, 1},
                    Shader.TileMode.CLAMP));
            c.drawRect(0, dp(100), w, dp(264), paint);
            paint.setShader(null);
            write(c, "INDIA BY ROAD", centre, 37, 10, medium, .16f, INK);
            paint.setColor(ORANGE);
            paint.setStrokeWidth(dp(1.4f));
            c.drawLine(centre - dp(84), dp(34), centre - dp(55), dp(34), paint);
            c.drawLine(centre + dp(55), dp(34), centre + dp(84), dp(34), paint);
            float big = Math.min(55, textWidth * .13f);
            write(c, "Road trips", centre, 96, big, serif, -.05f, INK);
            float x = centre + paint.measureText("Road trips") / 2 + dp(5);
            paint.setColor(ORANGE);
            paint.setStrokeWidth(dp(1.7f));
            paint.setStrokeCap(Paint.Cap.ROUND);
            c.drawLine(x, dp(60), x + dp(2), dp(53), paint);
            c.drawLine(x + dp(4), dp(64), x + dp(12), dp(56), paint);
            c.drawLine(x + dp(9), dp(68), x + dp(16), dp(66), paint);
            write(c, "worth tasting.", centre, 148, big, italic, -.056f, 0xffc84418);
            float copy = Math.min(16, textWidth * .043f);
            write(
                c,
                "Find great food along your route and local",
                centre,
                177,
                copy,
                body,
                -.014f,
                INK);
            write(c, "favourites when you arrive.", centre, 198, copy, body, -.014f, INK);
          }
        };
    hero.setContentDescription(
        "India by road. Road trips worth tasting. Find great food along your route and local"
            + " favourites when you arrive.");
    return hero;
  }

  // Rasterise the road network once per layout on the route worker. Replaying
  // thousands of antialiased segments on every frame can block the renderer
  // while a sheet opens or the user scrolls, especially on software GPUs.
  View map(
      Roads.Result route, City from, City to, java.util.List<Roads.Stop> chosen, Executor worker) {
    View view =
        new View(context) {
          private Bitmap preview;
          private volatile int request;

          @Override
          protected void onSizeChanged(int w, int h, int oldWidth, int oldHeight) {
            int version = ++request;
            if (w <= 0 || h <= 0) return;
            worker.execute(
                () -> {
                  if (request != version) return;
                  Bitmap image = new MapPainter(w, h, route, from, to, chosen).render();
                  post(
                      () -> {
                        if (version != request) return;
                        preview = image;
                        invalidate();
                      });
                });
          }

          @Override
          protected void onDraw(Canvas canvas) {
            if (preview != null) canvas.drawBitmap(preview, 0, 0, null);
            else canvas.drawColor(GREEN);
          }
        };
    view.setContentDescription("Road overview from " + from.name + " to " + to.name);
    return view;
  }

  private final class MapPainter {
    final int w, h;
    final Roads.Result route;
    final City from, to;
    final java.util.List<Roads.Stop> chosen;

    MapPainter(
        int w, int h, Roads.Result route, City from, City to, java.util.List<Roads.Stop> chosen) {
      this.w = w;
      this.h = h;
      this.route = route;
      this.from = from;
      this.to = to;
      this.chosen = chosen;
    }

    int getWidth() {
      return w;
    }

    int getHeight() {
      return h;
    }

    final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    final Path path = new Path(), clip = new Path();
    float[] mainRoads, localRoads;

    float[] screen(float[] geo) {
      float[] result = new float[geo.length];
      for (int i = 0; i < geo.length; i += 2) {
        result[i] = (float) ((geo[i] - lon) * scale * cos) + getWidth() / 2f;
        result[i + 1] = (float) ((lat - geo[i + 1]) * scale) + getHeight() / 2f;
      }
      return result;
    }

    final RectF bounds = new RectF();
    double lat, lon, scale, cos;

    float x(Point p) {
      return (float) ((p.lon - lon) * scale * cos) + getWidth() / 2f;
    }

    float y(Point p) {
      return (float) ((lat - p.lat) * scale) + getHeight() / 2f;
    }

    void marker(Canvas c, Point p, int color, int radius, String label) {
      float x = x(p), y = y(p);
      paint.setColor(WHITE);
      c.drawCircle(x, y, dp(radius + 2), paint);
      paint.setColor(color);
      c.drawCircle(x, y, dp(radius), paint);
      if (label == null) return;
      paint.setTextSize(dp(11));
      paint.setTypeface(medium);
      paint.setTextAlign(Paint.Align.CENTER);
      if (p == from || p == to) {
        float width = Math.min(getWidth() - dp(8), paint.measureText(label) + dp(16));
        float l = Math.min(getWidth() - width - dp(4), Math.max(dp(4), x - width / 2));
        float t = y > getHeight() / 2f ? y + dp(9) : y - dp(30);
        paint.setColor(WHITE);
        bounds.set(l, t, l + width, t + dp(21));
        c.drawRoundRect(bounds, dp(5), dp(5), paint);
        paint.setColor(INK);
        paint.setTextScaleX(Math.min(1, (width - dp(10)) / paint.measureText(label)));
        c.drawText(label, l + width / 2, t + dp(14), paint);
        paint.setTextScaleX(1);
      } else {
        paint.setColor(WHITE);
        c.drawText(label, x, y + dp(4), paint);
      }
    }

    Bitmap render() {
      double minX = 180, maxX = -180, minY = 90, maxY = -90;
      for (Point p : route.points) {
        minX = Math.min(minX, p.lon);
        maxX = Math.max(maxX, p.lon);
        minY = Math.min(minY, p.lat);
        maxY = Math.max(maxY, p.lat);
      }
      for (Roads.Stop stop : chosen) {
        Point p = stop.point;
        minX = Math.min(minX, p.lon);
        maxX = Math.max(maxX, p.lon);
        minY = Math.min(minY, p.lat);
        maxY = Math.max(maxY, p.lat);
      }
      lat = (minY + maxY) / 2;
      lon = (minX + maxX) / 2;
      cos = Math.cos(Math.toRadians(lat));
      scale =
          Math.min(
              (w - dp(86)) / Math.max(.001, (maxX - minX) * cos),
              (h - dp(72)) / Math.max(.001, maxY - minY));
      mainRoads = screen(route.mainRoads);
      localRoads = screen(route.localRoads);
      clip.reset();
      bounds.set(0, 0, w, h + dp(20));
      clip.addRoundRect(bounds, dp(18), dp(18), Path.Direction.CW);
      path.reset();
      path.moveTo(x(from), y(from));
      // A fraction of a pixel is enough to preserve visible bends.
      float px = x(from), py = y(from);
      for (Point p : route.points) {
        float nx = x(p), ny = y(p);
        if (Math.abs(px - nx) + Math.abs(py - ny) < 0.55f) continue;
        path.lineTo(nx, ny);
        px = nx;
        py = ny;
      }
      path.lineTo(x(to), y(to));
      Bitmap bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
      Canvas c = new Canvas(bitmap);
      c.save();
      c.clipPath(clip);
      c.drawColor(0xffe8eddb);
      paint.setStyle(Paint.Style.STROKE);
      paint.setStrokeCap(Paint.Cap.ROUND);
      paint.setStrokeWidth(1.2f * density);
      paint.setColor(0xfffdfcf4);
      c.drawLines(localRoads, paint);
      paint.setStrokeWidth(2.05f * density);
      paint.setColor(0xffd6d4bc);
      c.drawLines(mainRoads, paint);
      paint.setStrokeWidth(1.25f * density);
      paint.setColor(0xfffffae9);
      c.drawLines(mainRoads, paint);
      paint.setStrokeJoin(Paint.Join.ROUND);
      paint.setStrokeWidth(dp(7));
      paint.setColor(WHITE);
      c.drawPath(path, paint);
      paint.setColor(0xff246347);
      paint.setStrokeWidth(dp(3.7f));
      c.drawPath(path, paint);
      paint.setStyle(Paint.Style.FILL);
      marker(c, from, INK, 6, from.name);
      marker(c, to, ORANGE, 6, to.name);
      int i = 0;
      for (Roads.Stop stop : chosen)
        marker(c, stop.point, stop.place == null ? INK : ORANGE, 10, String.valueOf(++i));
      c.restore();
      return bitmap;
    }
  }
}
