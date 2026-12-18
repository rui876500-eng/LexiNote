package com.rui876500.lexinote;

import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewParent;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int LIGHT_NAV_FALLBACK_SCRIM = 0x80000000;

    private InsetsBackgroundDrawable chromeBackground;
    private View rootContainer;
    private boolean hasExplicitAppearance = false;
    private int lastTopColor;
    private int lastBottomColor;
    private boolean lastDarkTop;
    private boolean lastDarkBottom;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(SystemChromePlugin.class);
        super.onCreate(savedInstanceState);

        boolean systemDark = isSystemNightMode(getResources().getConfiguration());
        int initialBg = Color.parseColor(systemDark ? "#121316" : "#F8F9FA");

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        applyTransparentSystemBars(window, systemDark);

        chromeBackground = new InsetsBackgroundDrawable(initialBg, initialBg);
        window.getDecorView().setBackgroundColor(initialBg);

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.setBackgroundColor(initialBg);
            ViewParent parent = webView.getParent();
            if (parent instanceof View) {
                rootContainer = (View) parent;
            }
        }
        if (rootContainer == null) {
            rootContainer = findViewById(android.R.id.content);
        }

        if (rootContainer != null) {
            rootContainer.setBackground(chromeBackground);
            ViewCompat.setOnApplyWindowInsetsListener(rootContainer, (view, windowInsets) -> {
                Insets sys = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottom = Math.max(sys.bottom, ime.bottom);

                chromeBackground.setInsets(sys.top, bottom);
                view.setPadding(sys.left, sys.top, sys.right, bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(rootContainer);
        }

        applySystemBarAppearanceInternal(initialBg, initialBg, systemDark, systemDark);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (chromeBackground != null) {
            applySystemBarAppearanceInternal(lastTopColor, lastBottomColor, lastDarkTop, lastDarkBottom);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (chromeBackground == null) {
            return;
        }
        if (hasExplicitAppearance) {
            applySystemBarAppearanceInternal(lastTopColor, lastBottomColor, lastDarkTop, lastDarkBottom);
        } else {
            boolean systemDark = isSystemNightMode(newConfig);
            int bg = Color.parseColor(systemDark ? "#121316" : "#F8F9FA");
            applySystemBarAppearanceInternal(bg, bg, systemDark, systemDark);
        }
    }

    private static boolean isSystemNightMode(Configuration config) {
        int nightMask = config.uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return nightMask == Configuration.UI_MODE_NIGHT_YES;
    }

    @SuppressWarnings("deprecation")
    private static void applyTransparentSystemBars(Window window, boolean darkBottom) {
        window.clearFlags(
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
                | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION
        );
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O && !darkBottom) {
            // API 23-25 cannot render dark nav-bar icons; use a subtle scrim so white icons stay legible
            window.setNavigationBarColor(LIGHT_NAV_FALLBACK_SCRIM);
        } else {
            window.setNavigationBarColor(Color.TRANSPARENT);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
    }

    public void applySystemBarAppearance(int topColor, int bottomColor, boolean darkTop, boolean darkBottom) {
        hasExplicitAppearance = true;
        applySystemBarAppearanceInternal(topColor, bottomColor, darkTop, darkBottom);
    }

    private void applySystemBarAppearanceInternal(int topColor, int bottomColor, boolean darkTop, boolean darkBottom) {
        lastTopColor = topColor;
        lastBottomColor = bottomColor;
        lastDarkTop = darkTop;
        lastDarkBottom = darkBottom;

        Window window = getWindow();
        applyTransparentSystemBars(window, darkBottom);
        if (chromeBackground != null) {
            chromeBackground.setColors(topColor, bottomColor);
        }
        window.getDecorView().setBackgroundColor(bottomColor);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(bottomColor);
        }
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!darkTop);
            controller.setAppearanceLightNavigationBars(!darkBottom);
        }
    }

    private static final class InsetsBackgroundDrawable extends Drawable {

        private final Paint paint = new Paint();
        private int topColor;
        private int bottomColor;
        private int topInset;
        private int bottomInset;

        InsetsBackgroundDrawable(int topColor, int bottomColor) {
            this.topColor = topColor;
            this.bottomColor = bottomColor;
        }

        void setColors(int topColor, int bottomColor) {
            this.topColor = topColor;
            this.bottomColor = bottomColor;
            invalidateSelf();
        }

        void setInsets(int topInset, int bottomInset) {
            if (this.topInset != topInset || this.bottomInset != bottomInset) {
                this.topInset = topInset;
                this.bottomInset = bottomInset;
                invalidateSelf();
            }
        }

        @Override
        public void draw(@NonNull Canvas canvas) {
            Rect b = getBounds();
            paint.setColor(bottomColor);
            canvas.drawRect(b, paint);
            if (topInset > 0) {
                paint.setColor(topColor);
                canvas.drawRect(b.left, b.top, b.right, Math.min(b.bottom, b.top + topInset), paint);
            }
            if (bottomInset > 0) {
                paint.setColor(bottomColor);
                canvas.drawRect(b.left, Math.max(b.top, b.bottom - bottomInset), b.right, b.bottom, paint);
            }
        }

        @Override
        public void setAlpha(int alpha) {
            paint.setAlpha(alpha);
            invalidateSelf();
        }

        @Override
        public void setColorFilter(@Nullable ColorFilter colorFilter) {
            paint.setColorFilter(colorFilter);
            invalidateSelf();
        }

        @Override
        @SuppressWarnings("deprecation")
        public int getOpacity() {
            return PixelFormat.OPAQUE;
        }
    }
}
