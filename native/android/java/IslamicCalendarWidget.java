package com.cryptopanda94.quranduas;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/** Night-style widget, drawn by {@link NightWidgets}. */
public class IslamicCalendarWidget extends AppWidgetProvider {
    static void updateAll(Context ctx, AppWidgetManager m, int[] ids) { NightWidgets.update(ctx, m, ids, NightWidgets.CALENDAR); }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager m, int[] ids) { updateAll(ctx, m, ids); }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager m, int id, Bundle o) { updateAll(ctx, m, new int[]{ id }); }
}
