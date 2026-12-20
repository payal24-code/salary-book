# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# Capgo CapacitorUpdater uses WorkManager + Room. R8 strips the generated
# Room database ctor/reflection targets, which crashes on app startup:
# "NoSuchMethodException: androidx.work.impl.WorkDatabase_Impl.<init> []"
-keep class * extends androidx.room.RoomDatabase
-keepclassmembers class * extends androidx.room.RoomDatabase {
    <init>(...);
}
-keep class * extends androidx.sqlite.db.SupportSQLiteOpenHelper$Factory
-keep @androidx.room.Database class * { *; }
-keep class androidx.room.** { *; }
-dontwarn androidx.room.paging.**

-keep class androidx.work.** { *; }
-keep class * extends androidx.work.ListenableWorker
-keep class * extends androidx.work.InputMerger
-keep class * extends androidx.startup.Initializer
-keep class androidx.startup.** { *; }

