package com.cryptopanda94.quranduas;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * The night-style widgets (Islamic Date, Islamic Calendar, Prayers Today, Verse of the Day · Night).
 * Each one is drawn as a picture so it looks the same as on iPhone, then shown in a single ImageView.
 */
final class NightWidgets {
    private NightWidgets() {}

    static final int TOP = 0xFF16263B, BOTTOM = 0xFF0D1828;
    static final int GOLD = 0xFFE3B453, MUTED = 0xFF9FB0C4, SOFT = 0xFFDFE7F0, TRACK = 0xFF26384F, WHITE = 0xFFFFFFFF;
    static final int JOY = 0xFF3CCF7E, GRIEF = 0xFFF0605A, BRAND = 0xFF2378C0;
    static final String[] MONTHS = {"Muharram", "Safar", "Rabi al-Awwal", "Rabi al-Thani", "Jumada al-Awwal", "Jumada al-Thani",
            "Rajab", "Shaban", "Ramadan", "Shawwal", "Dhul Qadah", "Dhul Hijjah"};

    static final int DATE = 0, CALENDAR = 1, PRAYED = 2, VERSE = 3;

    // ---------- data ----------

    static String todayKey(long t) {
        Calendar c = Calendar.getInstance(); c.setTimeInMillis(t);
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    static JSONArray cal(JSONObject data) { return data == null ? null : data.optJSONArray("cal"); }

    static int indexOf(JSONArray cal, String key) {
        if (cal == null) return -1;
        for (int i = 0; i < cal.length(); i++) { JSONObject d = cal.optJSONObject(i); if (d != null && key.equals(d.optString("d"))) return i; }
        return -1;
    }

    static String monthName(JSONObject data, int m) {
        JSONArray ms = data == null ? null : data.optJSONArray("months");
        if (ms != null && m >= 1 && m <= ms.length()) return ms.optString(m - 1);
        return m >= 1 && m <= 12 ? MONTHS[m - 1] : "";
    }

    static int evColor(int k) { return k == 1 ? JOY : (k == 0 ? GRIEF : GOLD); }

    // ---------- drawing helpers ----------

    static TextPaint paint(float px, int color, boolean bold) {
        TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        p.setTextSize(px); p.setColor(color);
        p.setTypeface(Typeface.create(bold ? "sans-serif-medium" : "sans-serif", bold ? Typeface.BOLD : Typeface.NORMAL));
        return p;
    }

    static void background(Canvas c, int w, int h, float r, boolean verse) {
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        if (verse) bg.setShader(new RadialGradient(w * 0.3f, h * 0.2f, Math.max(w, h) * 0.95f,
                new int[]{0xFF3F78B5, 0xFF1D4775, 0xFF0F2541}, new float[]{0f, 0.45f, 1f}, Shader.TileMode.CLAMP));
        else bg.setShader(new LinearGradient(0, 0, w, h, TOP, BOTTOM, Shader.TileMode.CLAMP));
        c.drawRoundRect(new RectF(0, 0, w, h), r, r, bg);
    }

    /** The little app mark in the top-right corner. */
    static void mark(Canvas c, float right, float top, float s) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); p.setColor(BRAND);
        c.drawRoundRect(new RectF(right - s, top, right, top + s), s * 0.28f, s * 0.28f, p);
        // crescent
        Paint w = new Paint(Paint.ANTI_ALIAS_FLAG); w.setColor(WHITE);
        float cx = right - s / 2, cy = top + s / 2, r = s * 0.3f;
        c.drawCircle(cx, cy, r, w);
        p.setColor(BRAND); c.drawCircle(cx + r * 0.45f, cy - r * 0.3f, r * 0.85f, p);
    }

    static float text(Canvas c, String s, float x, float baseline, TextPaint p, float maxW) {
        String t = TextUtils.ellipsize(s, p, maxW, TextUtils.TruncateAt.END).toString();
        c.drawText(t, x, baseline, p);
        return baseline;
    }

    static float spaced(TextPaint p, float em) { if (Build.VERSION.SDK_INT >= 21) p.setLetterSpacing(em); return 0; }

    @SuppressWarnings("deprecation")
    static StaticLayout layout(CharSequence s, TextPaint p, int w, Layout.Alignment a, int maxLines) {
        if (Build.VERSION.SDK_INT >= 23) {
            return StaticLayout.Builder.obtain(s, 0, s.length(), p, w).setAlignment(a).setMaxLines(maxLines)
                    .setEllipsize(TextUtils.TruncateAt.END).setLineSpacing(0, 1.05f).build();
        }
        return new StaticLayout(s, p, w, a, 1.05f, 0, false);
    }

    /** Draws weekday, big day, month, year and the next event; returns nothing. */
    static void dateBlock(Canvas c, JSONObject data, float x, float y, float w, float h, float u, long now) {
        JSONArray cal = cal(data);
        int i = indexOf(cal, todayKey(now));
        JSONObject d = i < 0 ? null : cal.optJSONObject(i);
        TextPaint wd = paint(10.5f * u, GOLD, true); spaced(wd, 0.09f);
        text(c, new SimpleDateFormat("EEEE", Locale.getDefault()).format(new Date(now)).toUpperCase(Locale.getDefault()), x, y + 11 * u, wd, w);
        if (d == null) {
            TextPaint m = paint(12 * u, WHITE, false);
            StaticLayout l = layout("Open Quran & Duas once to load the Islamic calendar", m, (int) w, Layout.Alignment.ALIGN_NORMAL, 4);
            c.save(); c.translate(x, y + 24 * u); l.draw(c); c.restore();
            return;
        }
        TextPaint big = paint(38 * u, WHITE, true);
        text(c, String.valueOf(d.optInt("hd")), x, y + 52 * u, big, w);
        text(c, monthName(data, d.optInt("hm")), x, y + 70 * u, paint(13.5f * u, WHITE, true), w);
        String g = new SimpleDateFormat("d MMM", Locale.getDefault()).format(new Date(now));
        text(c, d.optInt("hy") + " AH · " + g, x, y + 85 * u, paint(11 * u, MUTED, false), w);
        // next event within the data we have
        for (int j = i; j < cal.length(); j++) {
            JSONObject dj = cal.optJSONObject(j); JSONArray ev = dj == null ? null : dj.optJSONArray("ev");
            if (ev == null || ev.length() == 0) continue;
            JSONArray e = ev.optJSONArray(0);
            int k = e == null ? 2 : e.optInt(0, 2);
            String title = e == null ? "" : e.optString(1);
            int days = j - i;
            String lbl = days == 0 ? "TODAY" : (days == 1 ? "TOMORROW" : "IN " + days + " DAYS");
            android.text.SpannableStringBuilder sb = new android.text.SpannableStringBuilder();
            sb.append(lbl).append("  ");
            sb.setSpan(new android.text.style.ForegroundColorSpan(GOLD), 0, lbl.length(), android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            sb.setSpan(new android.text.style.StyleSpan(Typeface.BOLD), 0, lbl.length(), android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            sb.setSpan(new android.text.style.RelativeSizeSpan(0.9f), 0, lbl.length(), android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            sb.append(title);
            TextPaint ep = paint(10.5f * u, SOFT, false);
            StaticLayout l = layout(sb, ep, (int) (w - 10 * u), Layout.Alignment.ALIGN_NORMAL, 2);
            float top = y + h - l.getHeight();
            Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG); dot.setColor(evColor(k));
            c.drawCircle(x + 3 * u, top + l.getLineBaseline(0) - 3.5f * u, 3 * u, dot);
            c.save(); c.translate(x + 10 * u, top); l.draw(c); c.restore();
            break;
        }
    }

    static void calendarGrid(Canvas c, JSONObject data, float x, float y, float w, float u, long now) {
        JSONArray cal = cal(data);
        int i = indexOf(cal, todayKey(now));
        if (i < 0) return;
        JSONObject today = cal.optJSONObject(i);
        int hm = today.optInt("hm"), hy = today.optInt("hy");
        TextPaint t = paint(9.5f * u, MUTED, true); spaced(t, 0.08f);
        text(c, (monthName(data, hm) + " " + hy).toUpperCase(Locale.US), x, y + 10 * u, t, w - 24 * u);
        float cw = w / 7f, top = y + 18 * u, rh = 19 * u;
        TextPaint dh = paint(9.5f * u, 0xFF7F90A5, true); dh.setTextAlign(Paint.Align.CENTER);
        String[] names = {"M", "T", "W", "T", "F", "S", "S"};
        for (int k = 0; k < 7; k++) c.drawText(names[k], x + cw * k + cw / 2, top + 11 * u, dh);
        int lead = -1, col = 0, row = 1;
        Paint gold = new Paint(Paint.ANTI_ALIAS_FLAG); gold.setColor(GOLD);
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        for (int j = 0; j < cal.length(); j++) {
            JSONObject d = cal.optJSONObject(j);
            if (d == null) continue;
            if (d.optInt("hm") != hm || d.optInt("hy") != hy) continue;
            if (lead < 0) { lead = (d.optInt("w") + 6) % 7; col = lead; }
            float cx = x + cw * col + cw / 2, cy = top + rh * row + 8 * u;
            boolean isToday = j == i;
            if (isToday) c.drawCircle(cx, cy - 3.5f * u, 9.5f * u, gold);
            TextPaint n = paint(10.5f * u, isToday ? 0xFF10192A : SOFT, isToday); n.setTextAlign(Paint.Align.CENTER);
            c.drawText(String.valueOf(d.optInt("hd")), cx, cy, n);
            JSONArray ev = d.optJSONArray("ev");
            if (!isToday && ev != null && ev.length() > 0) {
                int k = 2; boolean grief = false;
                for (int e = 0; e < ev.length(); e++) { JSONArray ee = ev.optJSONArray(e); int kk = ee == null ? 2 : ee.optInt(0, 2); if (kk == 0) grief = true; if (e == 0) k = kk; }
                dot.setColor(evColor(grief ? 0 : k));
                c.drawCircle(cx, cy + 4.5f * u, 2 * u, dot);
            }
            if (++col == 7) { col = 0; row++; }
        }
    }

    static void prayed(Canvas c, JSONObject data, float x, float y, float w, float h, float u, long now, Context ctx) {
        TextPaint wd = paint(10.5f * u, GOLD, true); spaced(wd, 0.09f);
        text(c, "PRAYERS TODAY", x, y + 11 * u, wd, w - 24 * u);
        int done = 0;
        JSONObject pd = data == null ? null : data.optJSONObject("prayed");
        if (pd != null && todayKey(now).equals(pd.optString("d"))) { JSONArray k = pd.optJSONArray("k"); done = k == null ? 0 : Math.min(5, k.length()); }
        float r = 25 * u, cx = x + r + 4 * u, cy = y + 27 * u + r;
        Paint tr = new Paint(Paint.ANTI_ALIAS_FLAG); tr.setStyle(Paint.Style.STROKE); tr.setStrokeWidth(7 * u); tr.setColor(TRACK);
        c.drawCircle(cx, cy, r, tr);
        if (done > 0) {
            Paint pr = new Paint(tr); pr.setColor(GOLD); pr.setStrokeCap(Paint.Cap.ROUND);
            c.drawArc(new RectF(cx - r, cy - r, cx + r, cy + r), -90, 360f * done / 5, false, pr);
        }
        float tx = cx + r + 14 * u;
        text(c, done + "/5", tx, cy + 2 * u, paint(22 * u, WHITE, true), w - tx);
        text(c, "prayed", tx, cy + 17 * u, paint(11 * u, MUTED, false), w - tx);
        JSONObject next = WidgetData.nextPrayer(data, now);
        if (next != null) {
            String s = next.optString("n") + " at " + WidgetData.time(ctx, (long) next.optDouble("t", 0));
            text(c, s, x, y + h - 15 * u, paint(11.5f * u, SOFT, true), w);
        }
        String sub = done >= 5 ? "All done. Alhamdulillah" : (done == 0 ? "Mark prayers in the app" : (5 - done) + " to go. Keep it up.");
        text(c, sub, x, y + h - 1 * u, paint(10.5f * u, MUTED, false), w);
    }

    static void verse(Canvas c, JSONObject data, float x, float y, float w, float h, float u) {
        JSONObject a = WidgetData.todaysAyah(data);
        if (a == null) {
            TextPaint m = paint(13 * u, WHITE, false);
            StaticLayout l = layout("Open Quran & Duas once to load today's verse", m, (int) w, Layout.Alignment.ALIGN_CENTER, 3);
            c.save(); c.translate(x, y + (h - l.getHeight()) / 2); l.draw(c); c.restore();
            return;
        }
        TextPaint ar = paint(22 * u, WHITE, false);
        TextPaint en = paint(12.5f * u, 0xFFE4EDF7, true);
        TextPaint ref = paint(9 * u, GOLD, true); spaced(ref, 0.1f); ref.setTextAlign(Paint.Align.CENTER);
        StaticLayout la, le; float gap = 7 * u, total;
        float scale = 1f;
        do {
            ar.setTextSize(22 * u * scale); en.setTextSize(12.5f * u * scale);
            la = layout(a.optString("ar"), ar, (int) w, Layout.Alignment.ALIGN_CENTER, 2);
            le = layout("“" + a.optString("en") + "”", en, (int) w, Layout.Alignment.ALIGN_CENTER, 3);
            total = la.getHeight() + gap + le.getHeight() + gap + 11 * u;
            scale -= 0.08f;
        } while (total > h && scale > 0.55f);
        float top = y + Math.max(0, (h - total) / 2);
        c.save(); c.translate(x, top); la.draw(c); c.restore();
        top += la.getHeight() + gap;
        c.save(); c.translate(x, top); le.draw(c); c.restore();
        top += le.getHeight() + gap + 9 * u;
        String r = (a.optString("ref") + " · VERSE OF THE DAY").toUpperCase(Locale.US);
        c.drawText(TextUtils.ellipsize(r, ref, w, TextUtils.TruncateAt.END).toString(), x + w / 2, top, ref);
    }

    /** Draws one widget at the size the launcher gives it. */
    static Bitmap render(Context ctx, int kind, int wDp, int hDp, long now) {
        float dens = ctx.getResources().getDisplayMetrics().density;
        float scale = Math.min(dens, 2.5f);                 // keep the picture small enough for the launcher
        int w = Math.max(1, Math.round(wDp * scale)), h = Math.max(1, Math.round(hDp * scale));
        // u = size of one design point: the designs are made for 158 x 158 (small) and 338 x 158 (medium)
        float u = Math.min(w / ((kind == CALENDAR || kind == VERSE) ? 338f : 158f), h / 158f);
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        background(c, w, h, 22 * u, kind == VERSE);
        JSONObject data = WidgetData.load(ctx);
        float pad = 15 * u, ix = pad, iy = 14 * u, iw = w - 2 * pad, ih = h - 2 * iy;
        mark(c, w - 11 * u, 11 * u, 18 * u);
        switch (kind) {
            case DATE: dateBlock(c, data, ix, iy, iw - 22 * u, ih, u, now); break;
            case CALENDAR: {
                float lw = 136 * u;
                dateBlock(c, data, ix, iy, lw, ih, u, now);
                calendarGrid(c, data, ix + lw + 12 * u, iy - 2 * u, iw - lw - 12 * u, u, now);
                break;
            }
            case PRAYED: prayed(c, data, ix, iy, iw, ih, u, now, ctx); break;
            default: verse(c, data, ix + 10 * u, iy + 6 * u, iw - 20 * u, ih - 6 * u, u);
        }
        return b;
    }

    static void update(Context ctx, AppWidgetManager m, int[] ids, int kind) {
        if (ids == null) return;
        long now = System.currentTimeMillis();
        for (int id : ids) {
            Bundle o = m.getAppWidgetOptions(id);
            int wDp = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
            int hDp = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
            boolean wide = kind == CALENDAR || kind == VERSE;
            if (wDp <= 0) wDp = wide ? 320 : 150;
            if (hDp <= 0) hDp = 150;
            // keep the design's shape: never stretch it taller than wide designs allow
            if (wide) hDp = Math.min(hDp, Math.round(wDp * 158f / 338f) + 30);
            else hDp = Math.min(hDp, wDp + 20);
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_image);
            v.setImageViewBitmap(R.id.wi_img, render(ctx, kind, wDp, hDp, now));
            v.setContentDescription(R.id.wi_img, kind == DATE ? "Islamic date" : kind == CALENDAR ? "Islamic calendar" : kind == PRAYED ? "Prayers today" : "Verse of the day");
            v.setOnClickPendingIntent(R.id.wi_root, WidgetData.openApp(ctx));
            m.updateAppWidget(id, v);
        }
        // redraw at the next prayer (Prayers Today) or at midnight (a new date), whichever comes first
        if (ids.length > 0) {
            long at = WidgetData.nextMidnight();
            JSONObject next = WidgetData.nextPrayer(WidgetData.load(ctx), now);
            if (next != null) at = Math.min(at, (long) next.optDouble("t", 0));
            WidgetData.scheduleNextRefresh(ctx, at);
        }
    }
}
