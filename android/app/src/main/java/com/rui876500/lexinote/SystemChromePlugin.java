package com.rui876500.lexinote;

import android.app.Activity;
import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SystemChrome")
public class SystemChromePlugin extends Plugin {

    @PluginMethod
    public void setAppearance(final PluginCall call) {
        final String topHex = call.getString("topColor", "#F8F9FA");
        final String bottomHex = call.getString("bottomColor", "#F8F9FA");
        final boolean darkTop = Boolean.TRUE.equals(call.getBoolean("darkTop", false));
        final boolean darkBottom = Boolean.TRUE.equals(call.getBoolean("darkBottom", false));

        final int topColor = parseColorSafe(topHex, Color.parseColor("#F8F9FA"));
        final int bottomColor = parseColorSafe(bottomHex, Color.parseColor("#F8F9FA"));

        getBridge().executeOnMainThread(() -> {
            Activity activity = getActivity();
            if (activity instanceof MainActivity) {
                ((MainActivity) activity).applySystemBarAppearance(topColor, bottomColor, darkTop, darkBottom);
            }
            call.resolve();
        });
    }

    private static int parseColorSafe(String hex, int fallback) {
        if (hex == null || hex.trim().isEmpty()) {
            return fallback;
        }
        try {
            return Color.parseColor(hex.trim());
        } catch (IllegalArgumentException ex) {
            return fallback;
        }
    }
}
