# 发布版默认不混淆；WebView 的 JavaScript 接口需要保留方法名。
-keepclassmembers class com.yunxiu.wendao.MainActivity$AndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
