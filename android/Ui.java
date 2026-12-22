package in.raasta.roadguide;

import static in.raasta.roadguide.Artwork.*;

import android.app.Activity;
import android.app.Dialog;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.net.Uri;
import android.os.*;
import android.text.*;
import android.util.TypedValue;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import java.util.*;

/** Shared layout, typography and accessibility helpers for the phone and tablet views. */
abstract class Ui extends Activity {
  static final int MATCH = -1, WRAP = -2;
  Artwork art;
  FrameLayout root;
  Dialog dialog;
  int width, side;

  int dp(float value) {
    return art.dp(value);
  }

  int px(int size) {
    return size < 0 ? size : dp(size);
  }

  int contentWidth() {
    return width - side * 2;
  }

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    art = new Artwork(this);
    root = new FrameLayout(this);
    root.setBackgroundColor(PAPER);
    root.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    Window win = getWindow();
    win.setStatusBarColor(PAPER);
    win.setNavigationBarColor(PAPER);
    win.getDecorView()
        .setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    if (Build.VERSION.SDK_INT >= 35) {
      root.setOnApplyWindowInsetsListener(
          (v, insets) -> {
            Insets bars =
                insets.getInsets(
                    WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout()
                        | WindowInsets.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
          });
    }
    setContentView(root);
    if (Build.VERSION.SDK_INT >= 30) {
      WindowInsetsController bars = win.getInsetsController();
      int flags =
          WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
              | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
      if (bars != null) bars.setSystemBarsAppearance(flags, flags);
    }
    root.requestApplyInsets();
    resize();
  }

  void resize() {
    width = Math.min(620, getResources().getConfiguration().screenWidthDp);
    side = width < 360 ? 14 : 20;
  }

  void setPage(View view) {
    root.removeAllViews();
    root.addView(view, new FrameLayout.LayoutParams(dp(width), MATCH, Gravity.CENTER_HORIZONTAL));
  }

  LinearLayout layout(boolean row) {
    LinearLayout out = new LinearLayout(this);
    out.setOrientation(row ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
    if (row) out.setGravity(Gravity.CENTER_VERTICAL);
    return out;
  }

  LinearLayout row() {
    return layout(true);
  }

  LinearLayout col() {
    return layout(false);
  }

  <T extends View> T add(LinearLayout parent, T v, int w, int h) {
    parent.addView(v, new LinearLayout.LayoutParams(px(w), px(h)));
    return v;
  }

  <T extends View> T put(LinearLayout parent, T v) {
    return add(parent, v, MATCH, WRAP);
  }

  <T extends View> T flex(LinearLayout parent, T v) {
    boolean horizontal = parent.getOrientation() == LinearLayout.HORIZONTAL;
    parent.addView(
        v, new LinearLayout.LayoutParams(horizontal ? 0 : MATCH, horizontal ? WRAP : 0, 1));
    return v;
  }

  <T extends View> T over(FrameLayout parent, T v, int w, int h, int gravity, int x, int y) {
    FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(px(w), px(h), gravity);
    if ((gravity & Gravity.HORIZONTAL_GRAVITY_MASK) == Gravity.RIGHT) lp.rightMargin = dp(x);
    else lp.leftMargin = dp(x);
    lp.topMargin = dp(y);
    parent.addView(v, lp);
    return v;
  }

  void gap(LinearLayout p, int n) {
    boolean horizontal = p.getOrientation() == LinearLayout.HORIZONTAL;
    add(p, new Space(this), horizontal ? n : 1, horizontal ? 1 : n);
  }

  <T extends View> T pad(T v, int x, int y) {
    v.setPadding(dp(x), dp(y), dp(x), dp(y));
    return v;
  }

  void inset(View v, int left, int top, int right, int bottom) {
    v.setPadding(dp(left), dp(top), dp(right), dp(bottom));
  }

  GradientDrawable box(int bg, int radius, int border) {
    GradientDrawable d = new GradientDrawable();
    d.setColor(bg);
    d.setCornerRadius(dp(radius));
    if (border != 0) d.setStroke(Math.max(1, dp(.8f)), border);
    return d;
  }

  <T extends View> T rounded(T v, int bg, int r, int line) {
    v.setBackground(box(bg, r, line));
    return v;
  }

  <T extends View> T tap(T v, String name, Runnable f) {
    if (name != null) v.setContentDescription(name);
    v.setFocusable(true);
    v.setClickable(true);
    v.setOnClickListener(ev -> f.run());
    v.setForeground(
        new RippleDrawable(
            android.content.res.ColorStateList.valueOf(0x23153c32), null, box(Color.WHITE, 16, 0)));
    v.setAccessibilityDelegate(
        new View.AccessibilityDelegate() {
          @Override
          public void onInitializeAccessibilityNodeInfo(
              View host, android.view.accessibility.AccessibilityNodeInfo info) {
            super.onInitializeAccessibilityNodeInfo(host, info);
            info.setClassName("android.widget.Button");
          }
        });
    return v;
  }

  TextView text(String value, float size, Typeface typeface, int color) {
    TextView v = new TextView(this);
    v.setText(value);
    v.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
    v.setTypeface(typeface);
    v.setTextColor(color);
    v.setLetterSpacing(-.012f);
    v.setIncludeFontPadding(false);
    v.setLineSpacing(dp(2), 1);
    v.setGravity(Gravity.CENTER_VERTICAL);
    return v;
  }

  TextView copy(String value, float size) {
    return text(value, size, art.body, MUTED);
  }

  TextView label(String value, float size) {
    return text(value, size, art.medium, INK);
  }

  TextView title(String value, float size) {
    TextView t = text(value, size, art.serif, INK);
    t.setLetterSpacing(-.024f);
    if (Build.VERSION.SDK_INT >= 28) t.setAccessibilityHeading(true);
    return t;
  }

  TextView cap(String value) {
    TextView t = text(value.toUpperCase(Locale.ROOT), 10.5f, art.medium, MUTED);
    t.setLetterSpacing(.1f);
    return t;
  }

  TextView single(TextView v) {
    v.setSingleLine();
    v.setEllipsize(TextUtils.TruncateAt.END);
    return v;
  }

  TextView center(TextView v) {
    v.setGravity(Gravity.CENTER);
    return v;
  }

  ImageView icon(String name, int color) {
    return art.icon(name, color);
  }

  ImageView symbol(LinearLayout p, String name, int size, int color) {
    return add(p, icon(name, color), size, size);
  }

  ImageView circle(String ic, int inset, String name, Runnable f) {
    ImageView v = pad(icon(ic, INK), inset, inset);
    return tap(rounded(v, WHITE, 50, LINE), name, f);
  }

  LinearLayout button(String value, String ic, int bg, Runnable f) {
    LinearLayout b = rounded(row(), bg, 14, bg == WHITE ? LINE : 0);
    b.setGravity(Gravity.CENTER);
    b.setMinimumHeight(dp(49));
    pad(b, 10, 10);
    add(
        b,
        text(value, bg == ORANGE ? 17 : 15, art.medium, bg == WHITE ? INK : Color.WHITE),
        WRAP,
        WRAP);
    if (ic != null) {
      gap(b, 11);
      symbol(b, ic, 19, bg == WHITE ? INK : Color.WHITE);
    }
    return tap(b, value, f);
  }

  LinearLayout link(String value, String ic, Runnable f) {
    LinearLayout b = row();
    b.setMinimumHeight(dp(39));
    add(b, text(value, 14, art.medium, INK), WRAP, WRAP);
    if (ic != null) {
      gap(b, 5);
      symbol(b, ic, 16, INK);
    }
    return tap(b, value, f);
  }

  void divider(LinearLayout parent) {
    View v = new View(this);
    v.setBackgroundColor(LINE);
    parent.addView(v, new LinearLayout.LayoutParams(MATCH, Math.max(1, dp(.65f))));
  }

  void open(String url) {
    Uri uri = Uri.parse(url);
    if (!"https".equals(uri.getScheme())) return;
    try {
      startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
    } catch (ActivityNotFoundException e) {
      message("Install a browser to open this link.");
    }
  }

  void message(String value) {
    Toast.makeText(this, value, Toast.LENGTH_SHORT).show();
  }

  void close() {
    if (dialog != null) {
      dialog.dismiss();
      dialog = null;
    }
  }

  /** Dialog contents scroll independently, even with a large system font or keyboard. */
  void popup(String title, LinearLayout body, boolean fill) {
    close();
    Dialog d = new Dialog(this, android.R.style.Theme_Material_Light_Dialog_NoActionBar);
    dialog = d;
    LinearLayout content = pad(rounded(col(), PAPER, 22, 0), 20, 16);
    content.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    LinearLayout heading = put(content, row());
    flex(heading, title(title, 25));
    add(heading, circle("X", 10, "Close", d::dismiss), 40, 40);
    gap(content, 12);
    if (fill) flex(content, body);
    else {
      ScrollView scroll = new ScrollView(this);
      scroll.addView(body);
      put(content, scroll);
    }
    d.setContentView(content);
    Window window = d.getWindow();
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
    window.setDimAmount(.44f);
    window.setGravity(Gravity.CENTER);
    d.setOnDismissListener(
        x -> {
          if (dialog == d) dialog = null;
        });
    d.setCanceledOnTouchOutside(true);
    d.show();
    int h = getResources().getDisplayMetrics().heightPixels;
    window.setLayout(dp(width - 26), fill ? (int) (h * .87) : WRAP);
  }

  EditText search(String hint, java.util.function.Consumer<String> update) {
    EditText input = new EditText(this);
    input.setHint(hint);
    input.setTextColor(INK);
    input.setHintTextColor(MUTED);
    input.setTypeface(art.body);
    input.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
    input.setSingleLine(true);
    input.setSaveEnabled(false);
    input.setInputType(
        InputType.TYPE_CLASS_TEXT
            | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            | InputType.TYPE_TEXT_FLAG_CAP_WORDS);
    input.setImeOptions(
        EditorInfo.IME_ACTION_SEARCH | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
    input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
    input.setAutofillHints((String[]) null);
    input.setMinHeight(dp(50));
    pad(rounded(input, WHITE, 12, 0xffa1b5a6), 12, 8);
    input.addTextChangedListener(
        new TextWatcher() {
          public void onTextChanged(CharSequence s, int a, int b, int c) {}

          public void beforeTextChanged(CharSequence s, int a, int b, int c) {}

          public void afterTextChanged(Editable s) {
            update.accept(s.toString());
          }
        });
    return input;
  }
}
