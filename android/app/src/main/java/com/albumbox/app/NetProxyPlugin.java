package com.albumbox.app;

import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 通过 Android 原生 HTTP 请求访问网易云接口，绕过 WebView 的跨域限制。
 * 同时把专辑封面图片转成 base64 返回，避免混合内容/CDN 防盗链问题。
 */
@CapacitorPlugin(name = "NetProxy", permissions = {})
public class NetProxyPlugin extends Plugin {

    private static final String UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    private static final String REFERER = "https://music.163.com/";
    private static final String API_HOST = "https://music.163.com";

    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    /** 把 /api/xxx 映射为网易云真实路径 */
    private String resolveTarget(String path) {
        if (path == null) return null;
        if (path.startsWith("/api/search")) {
            return API_HOST + "/api/search/get/web" + subQuery(path);
        }
        java.util.regex.Matcher m = java.util.regex.Pattern
            .compile("^/api/album/(\\d+)/stats").matcher(path);
        if (m.find()) {
            return API_HOST + "/api/album/detail/dynamic?id=" + m.group(1);
        }
        m = java.util.regex.Pattern.compile("^/api/album/(\\d+)").matcher(path);
        if (m.find()) {
            return API_HOST + "/api/v1/album/" + m.group(1);
        }
        return null;
    }

    private String subQuery(String path) {
        int i = path.indexOf('?');
        return i < 0 ? "" : path.substring(i);
    }

    @PluginMethod
    public void get(PluginCall call) {
        final String path = call.getString("path");
        final String target = resolveTarget(path);
        if (target == null) {
            call.reject("unsupported path: " + path);
            return;
        }
        pool.execute(() -> {
            try {
                String body = httpGetText(target);
                JSObject ret = new JSObject();
                ret.put("data", body);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("request failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void image(PluginCall call) {
        final String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("missing url");
            return;
        }
        pool.execute(() -> {
            try {
                String full = url;
                if (full.startsWith("http://")) full = "https://" + full.substring(7);
                byte[] raw = httpGetBytes(full);
                JSObject ret = new JSObject();
                ret.put("dataUrl", "data:image/jpeg;base64," + Base64.encodeToString(raw, Base64.NO_WRAP));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("image failed: " + e.getMessage());
            }
        });
    }

    private HttpURLConnection open(String target) throws Exception {
        URL u = new URL(target);
        HttpURLConnection c = (HttpURLConnection) u.openConnection();
        c.setRequestProperty("User-Agent", UA);
        c.setRequestProperty("Referer", REFERER);
        c.setRequestProperty("Accept", "*/*");
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setInstanceFollowRedirects(true);
        return c;
    }

    private String httpGetText(String target) throws Exception {
        HttpURLConnection c = open(target);
        try {
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            String s = readAll(in);
            if (code >= 400) throw new Exception("HTTP " + code + " " + s.substring(0, Math.min(120, s.length())));
            return s;
        } finally {
            c.disconnect();
        }
    }

    private byte[] httpGetBytes(String target) throws Exception {
        HttpURLConnection c = open(target);
        try {
            int code = c.getResponseCode();
            if (code >= 400) throw new Exception("HTTP " + code);
            return readAllBytes(c.getInputStream());
        } finally {
            c.disconnect();
        }
    }

    private String readAll(InputStream in) throws Exception {
        if (in == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toString("UTF-8");
    }

    private byte[] readAllBytes(InputStream in) throws Exception {
        if (in == null) throw new Exception("empty body");
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toByteArray();
    }
}
