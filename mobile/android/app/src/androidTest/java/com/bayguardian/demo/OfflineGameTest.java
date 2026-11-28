package com.bayguardian.demo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import java.util.Scanner;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class OfflineGameTest {
    @Test
    public void installedGameContainsTheConfiguredOfflineEntry() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        try (InputStream config = app.getAssets().open("capacitor.config.json");
             Scanner scanner = new Scanner(config, "UTF-8").useDelimiter("\\A")) {
            assertEquals(new JSONObject(scanner.next()).getString("appId"), app.getPackageName());
        }
        try (InputStream entry = app.getAssets().open("public/index.html")) {
            assertTrue(entry.read() >= 0);
        }
    }
}
