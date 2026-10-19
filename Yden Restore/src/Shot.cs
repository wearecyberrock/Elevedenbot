using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace YdenRestore
{
    // Developer-only: renders each page to PNG using a demo vault so the UI can be reviewed without touching real data.
    public static class ShotRunner
    {
        public static void Prepare(string dir)
        {
            Directory.CreateDirectory(dir);
            string data = Path.Combine(dir, "_data"), vault = Path.Combine(dir, "_vault"), media = Path.Combine(dir, "_media");
            try { if (Directory.Exists(data)) Directory.Delete(data, true); if (Directory.Exists(vault)) Directory.Delete(vault, true); } catch { }
            Directory.CreateDirectory(data); Directory.CreateDirectory(vault); Directory.CreateDirectory(media);
            Environment.SetEnvironmentVariable("YDEN_DATA", data);

            var cfg = new AppSettings { custom_vault_path = vault, lifetime_freed = 14L * 1024 * 1024 * 1024 + 300L * 1024 * 1024, scan_folders = new List<string> { Path.Combine(media, "Downloaded Media"), Path.Combine(media, "CapCut Materials"), Path.Combine(media, "Videos") } };
            Store.Save(Paths.SettingsFile, cfg);

            var eng = new VaultEngine(); eng.SetVault(vault);
            Action<string, string, double, double, bool, bool> add = delegate(string name, string orig, double mb, double hoursAgo, bool inVault, bool onDisk)
            {
                if (inVault) File.WriteAllBytes(Path.Combine(vault, name), new byte[8]);
                if (onDisk) { Directory.CreateDirectory(Path.GetDirectoryName(orig)); File.WriteAllBytes(orig, new byte[8]); }
                eng.Manifest.files[name] = new ManifestFileEntry { original_path = orig, size_bytes = (long)(mb * 1024 * 1024), stashed_at = DateTime.Now.AddHours(-hoursAgo).ToString("yyyy-MM-dd HH:mm:ss"), status = "Stashed" };
            };
            string v = @"C:\Users\you\Videos\CapCut\";
            add("Interview_take2.mp4", v + "Interview_take2.mp4", 2457, 3, true, false);
            add("Beach_drone_4K.mov", v + "Beach_drone_4K.mov", 3891, 26, true, false);
            add("Podcast_ep14.wav", @"C:\Users\you\Music\Podcast_ep14.wav", 640, 30, true, false);
            add("b-roll_city_night.mp4", v + "b-roll_city_night.mp4", 1930, 52, true, false);
            add("Intro_animation.mov", Path.Combine(media, "Intro_animation.mov"), 420, 80, true, true);
            add("Logo_reveal.mp4", Path.Combine(media, "Logo_reveal.mp4"), 96, 120, false, true);
            add("Vlog_project_backup.zip", @"C:\Users\you\Documents\Vlog_project_backup.zip", 1120, 200, true, false);
            add("thumbnail_final.png", @"C:\Users\you\Pictures\thumbnail_final.png", 8.4, 220, true, false);
            add("bgm_lofi.mp3", @"C:\Users\you\Music\bgm_lofi.mp3", 12, 240, true, false);
            add("old_cut_v1.mp4", v + "old_cut_v1.mp4", 780, 400, false, false);
            eng.Save();

            var log = new ActivityLog();
            log.Data.items.Clear();
            Action<string, string, long, double> la = delegate(string k, string t, long b, double h)
            {
                log.Data.items.Add(new ActivityEntry { kind = k, text = t, bytes = b, time = DateTime.Now.AddHours(-h).ToString("yyyy-MM-dd HH:mm:ss") });
            };
            la("stash", "Vaulted 2 files", 6348L * 1024 * 1024, 3);
            la("restore", "Restored 1 file", 420L * 1024 * 1024, 20);
            la("restash", "Re-stashed 3 files", 1430L * 1024 * 1024, 26);
            la("error", "1 file(s) had problems", 0, 28);
            la("stash", "Vaulted 5 files", 4100L * 1024 * 1024, 52);
            la("undo", "Undid vaulting of 1 file", 96L * 1024 * 1024, 90);
            Store.Save(Paths.ActivityFile, log.Data);
        }

        static void Snap(Window win, FrameworkElement host, string file)
        {
            win.Dispatcher.Invoke(DispatcherPriority.Background, new Action(delegate { }));
            host.UpdateLayout();
            int w = (int)host.ActualWidth, h = (int)host.ActualHeight;
            var rtb = new RenderTargetBitmap(w, h, 96, 96, PixelFormats.Pbgra32);
            rtb.Render(host);
            var enc = new PngBitmapEncoder(); enc.Frames.Add(BitmapFrame.Create(rtb));
            using (var fs = File.Create(file)) enc.Save(fs);
        }

        static Brush Wallpaper(bool dark)
        {
            var g = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(1, 1) };
            if (dark) { g.GradientStops.Add(new GradientStop(Look.C("#1d3a73"), 0)); g.GradientStops.Add(new GradientStop(Look.C("#5a2a7a"), .55)); g.GradientStops.Add(new GradientStop(Look.C("#0f6070"), 1)); }
            else { g.GradientStops.Add(new GradientStop(Look.C("#a8c8ff"), 0)); g.GradientStops.Add(new GradientStop(Look.C("#e7b8ff"), .55)); g.GradientStops.Add(new GradientStop(Look.C("#9be8e0"), 1)); }
            return g;
        }

        public static void Run(Application app, Shell sh, string dir)
        {
            var win = sh.Win;
            win.Width = 1200; win.Height = 800; win.Left = 60; win.Top = 40;
            var root = sh.Root;
            win.Content = null;
            var host = new Grid { Background = Wallpaper(true), Width = 1160, Height = 760 };
            host.Children.Add(root);
            win.Content = host;
            win.Show();

            var steps = new List<Action>();
            string[] dummy = new string[0];
            steps.Add(delegate { sh.ForceTheme("dark"); host.Background = Wallpaper(true); sh.SetPageForShot("library"); sh.LibraryList.SelectedIndex = 1; sh.Toast("Vaulted 2 files · Freed 6.2 GB from this PC"); });
            steps.Add(delegate { Snap(win, host, Path.Combine(dir, "1-library-dark.png")); sh.ForceTheme("light"); host.Background = Wallpaper(false); sh.LibraryList.SelectedIndex = 4; sh.ProgressForShot(); });
            steps.Add(delegate { Snap(win, host, Path.Combine(dir, "2-library-light.png")); sh.HideOverlaysForShot(); sh.ForceTheme("dark"); host.Background = Wallpaper(true); sh.SetPageForShot("insights"); });
            steps.Add(delegate
            {
                Snap(win, host, Path.Combine(dir, "3-insights-dark.png"));
                sh.SetPageForShot("scan");
                string m = Path.Combine(dir, "_media");
                sh.SeedScanForShot(new[] {
                    sh.NewItemForShot(Path.Combine(m, @"Downloaded Media\clip_0192_raw.mp4"), 1800L * 1024 * 1024, DateTime.Now.AddDays(-3), VaultState.OnDisk),
                    sh.NewItemForShot(Path.Combine(m, @"Downloaded Media\sunset_timelapse.mov"), 940L * 1024 * 1024, DateTime.Now.AddDays(-9), VaultState.OnDisk),
                    sh.NewItemForShot(Path.Combine(m, @"CapCut Materials\voiceover_final.wav"), 310L * 1024 * 1024, DateTime.Now.AddDays(-20), VaultState.OnDisk),
                    sh.NewItemForShot(Path.Combine(m, @"Videos\screen_recording_0412.mp4"), 220L * 1024 * 1024, DateTime.Now.AddDays(-40), VaultState.OnDisk)
                });
                foreach (var it in sh.ScanItemsForShot()) it.IsChecked = it.Size > 500L * 1024 * 1024;
            });
            steps.Add(delegate { Snap(win, host, Path.Combine(dir, "4-scan-dark.png")); sh.SetPageForShot("activity"); });
            steps.Add(delegate { Snap(win, host, Path.Combine(dir, "5-activity-dark.png")); sh.ForceTheme("light"); host.Background = Wallpaper(false); sh.SetPageForShot("settings"); });
            steps.Add(delegate { Snap(win, host, Path.Combine(dir, "6-settings-light.png")); sh.ForceTheme("dark"); host.Background = Wallpaper(true); sh.ForceAccent("purple"); sh.SetPageForShot("library"); sh.OpenPaletteForShot(); });
            steps.Add(delegate { Snap(win, host, Path.Combine(dir, "7-palette-dark.png")); sh.HideOverlaysForShot(); sh.ForceAccent("blue"); sh.DialogForShot(); });
            steps.Add(delegate { Snap(win, host, Path.Combine(dir, "8-dialog-dark.png")); File.WriteAllText(Path.Combine(dir, "done.txt"), "ok"); sh.Quit(); });

            int i = 0;
            var t = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(1100) };
            t.Tick += delegate
            {
                if (i >= steps.Count) { t.Stop(); return; }
                try { steps[i](); } catch (Exception ex) { File.WriteAllText(Path.Combine(dir, "error.txt"), ex.ToString()); sh.Quit(); }
                i++;
            };
            t.Start();
        }
    }
}
