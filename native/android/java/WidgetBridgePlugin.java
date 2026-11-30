package com.cryptopanda94.quranduas;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** JS: Capacitor.registerPlugin('WidgetBridge').update({ data: '<json>' }) */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("missing data");
            return;
        }
        Context ctx = getContext();
        ctx.getSharedPreferences(WidgetData.PREFS, Context.MODE_PRIVATE)
                .edit().putString(WidgetData.KEY, data).apply();
        WidgetData.refreshAll(ctx);
        call.resolve();
    }

    /**
     * The app draws edge-to-edge; the strips behind the status bar and the navigation bar show this colour.
     * JS: setBars({ color: '#e8f2fa', dark: false }) whenever the theme changes.
     */
    @PluginMethod
    public void setBars(PluginCall call) {
        String c = call.getString("color", "#e8f2fa");
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        Activity a = getActivity();
        if (a == null) { call.resolve(); return; }
        a.runOnUiThread(() -> {
            try {
                a.getWindow().getDecorView().setBackgroundColor(Color.parseColor(c));
                WindowInsetsControllerCompat w = WindowCompat.getInsetsController(a.getWindow(), a.getWindow().getDecorView());
                w.setAppearanceLightStatusBars(!dark);
                w.setAppearanceLightNavigationBars(!dark);
            } catch (Exception ignored) { }
            call.resolve();
        });
    }
}
