using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Shell;
using System.Windows.Threading;
using Path = System.IO.Path;
using WPath = System.Windows.Shapes.Path;

namespace YdenRestore
{
    // ================= view models =================
    public class FileItem : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;
        public string Key { get; set; }
        public string Name { get; set; }
        public string Folder { get; set; }
        public string Path { get; set; }
        public string Kind { get; set; }
        public string Glyph { get; set; }
        public string SizeText { get; set; }
        public string StatusText { get; set; }
        public string DateText { get; set; }
        public string OriginalPath { get; set; }
        public long Size { get; set; }
        public DateTime Date { get; set; }
        public VaultState State { get; set; }
        public Brush KindBrush { get; set; }
        public Brush KindSoft { get; set; }
        public Brush StatusBrush { get; set; }
        public Brush StatusSoft { get; set; }
        bool isChecked;
        public bool IsChecked
        {
            get { return isChecked; }
            set { if (isChecked != value) { isChecked = value; if (PropertyChanged != null) PropertyChanged(this, new PropertyChangedEventArgs("IsChecked")); } }
        }
    }

    public class KindStat { public string Label { get; set; } public string Glyph { get; set; } public Brush Brush { get; set; } public double Percent { get; set; } public string SizeText { get; set; } }
    public class ActItem { public string Text { get; set; } public string Detail { get; set; } public string Ago { get; set; } public string Glyph { get; set; } public Brush Brush { get; set; } public Brush Soft { get; set; } }
    public class PalItem { public string Glyph { get; set; } public string Title { get; set; } public string Hint { get; set; } public Action Run { get; set; } }

    public static class Look
    {
        public static SolidColorBrush B(string hex)
        {
            var b = new SolidColorBrush((Color)ColorConverter.ConvertFromString(hex));
            b.Freeze();
            return b;
        }
        public static Color C(string hex) { return (Color)ColorConverter.ConvertFromString(hex); }

        public static readonly Dictionary<string, string> Accents = new Dictionary<string, string>
        {
            { "blue", "#0A84FF" }, { "purple", "#BF5AF2" }, { "pink", "#FF375F" }, { "orange", "#FF9F0A" }, { "green", "#30D158" }, { "graphite", "#8E8E93" }
        };

        public static string KindColor(string kind)
        {
            switch (kind)
            {
                case "Video": return "#BF5AF2";
                case "Audio": return "#FF9F0A";
                case "Image": return "#30D158";
                case "Project": return "#0A84FF";
                case "Archive": return "#FF375F";
                default: return "#8E8E93";
            }
        }
        public static string KindGlyph(string kind)
        {
            switch (kind)
            {
                case "Video": return "";
                case "Audio": return "";
                case "Image": return "";
                case "Project": return "";
                case "Archive": return "";
                default: return "";
            }
        }
        public static SolidColorBrush Soft(string hex)
        {
            Color c = C(hex); c.A = 0x2E;
            var b = new SolidColorBrush(c); b.Freeze(); return b;
        }
    }

    // ================= floating orb =================
    public class FloatOrb : Window
    {
        readonly Shell shell;
        readonly Border scaleHost;
        readonly ScaleTransform scale = new ScaleTransform(1, 1);
        readonly WPath ring;
        readonly Border badge;
        readonly TextBlock badgeText;
        readonly Ellipse glow;

        public FloatOrb(Shell s)
        {
            shell = s;
            WindowStyle = WindowStyle.None; AllowsTransparency = true; Background = Brushes.Transparent;
            ShowInTaskbar = false; Topmost = true; ResizeMode = ResizeMode.NoResize;
            Width = 96; Height = 96; AllowDrop = true; ShowActivated = false;
            ToolTip = "Betta File Explorer — drop files here to send them to your vault";

            var grid = new Grid { Width = 96, Height = 96, Background = Brushes.Transparent };
            scaleHost = new Border { Width = 70, Height = 70, RenderTransformOrigin = new Point(.5, .5), RenderTransform = scale };

            glow = new Ellipse { Width = 70, Height = 70, Fill = Look.B("#0A84FF"), Opacity = 0, Effect = new System.Windows.Media.Effects.BlurEffect { Radius = 18 } };
            var inner = new Grid();
            var disc = new Ellipse { Width = 66, Height = 66, StrokeThickness = 1.2 };
            disc.Fill = new LinearGradientBrush(Look.C("#64D2FF"), Look.C("#BF5AF2"), 55) { GradientStops = new GradientStopCollection { new GradientStop(Look.C("#64D2FF"), 0), new GradientStop(Look.C("#0A84FF"), .55), new GradientStop(Look.C("#BF5AF2"), 1) } };
            disc.Stroke = new SolidColorBrush(Color.FromArgb(120, 255, 255, 255));
            disc.Effect = new System.Windows.Media.Effects.DropShadowEffect { BlurRadius = 18, ShadowDepth = 4, Opacity = .45, Color = Colors.Black };
            var shine = new Ellipse { Width = 54, Height = 30, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 5, 0, 0) };
            shine.Fill = new LinearGradientBrush(Color.FromArgb(150, 255, 255, 255), Color.FromArgb(0, 255, 255, 255), 90);
            var glyph = new TextBlock { Text = "", FontFamily = new FontFamily("Segoe Fluent Icons, Segoe MDL2 Assets"), FontSize = 28, Foreground = Brushes.White, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
            ring = new WPath { Stroke = Brushes.White, StrokeThickness = 3.5, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round, Visibility = Visibility.Collapsed };
            inner.Children.Add(disc); inner.Children.Add(shine); inner.Children.Add(glyph); inner.Children.Add(ring);
            scaleHost.Child = inner;

            badgeText = new TextBlock { Foreground = Brushes.White, FontSize = 11, FontWeight = FontWeights.Bold, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
            badge = new Border { Background = Look.B("#FF453A"), CornerRadius = new CornerRadius(9), MinWidth = 18, Height = 18, Padding = new Thickness(5, 0, 5, 0), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 10, 10, 0), Child = badgeText, Visibility = Visibility.Collapsed };

            grid.Children.Add(glow); grid.Children.Add(scaleHost); grid.Children.Add(badge);
            Content = grid;

            MouseEnter += delegate { Pulse(1.08); };
            MouseLeave += delegate { Pulse(1.0); };
            DragEnter += delegate(object o, DragEventArgs e) { e.Effects = DragDropEffects.Copy; Pulse(1.22); glow.Opacity = .85; e.Handled = true; };
            DragOver += delegate(object o, DragEventArgs e) { e.Effects = DragDropEffects.Copy; e.Handled = true; };
            DragLeave += delegate { Pulse(1.0); glow.Opacity = 0; };
            Drop += delegate(object o, DragEventArgs e)
            {
                Pulse(1.0); glow.Opacity = 0;
                string[] files = e.Data.GetData(DataFormats.FileDrop) as string[];
                if (files != null) shell.AddPaths(files);
                e.Handled = true;
            };
            MouseLeftButtonDown += OnDown;
            MouseRightButtonUp += delegate { ShowMenu(); };
        }

        void Pulse(double to)
        {
            var a = new DoubleAnimation(to, TimeSpan.FromMilliseconds(180)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } };
            scale.BeginAnimation(ScaleTransform.ScaleXProperty, a);
            scale.BeginAnimation(ScaleTransform.ScaleYProperty, a);
        }

        void OnDown(object sender, MouseButtonEventArgs e)
        {
            double x = Left, y = Top;
            try { DragMove(); } catch { }
            if (Math.Abs(Left - x) < 4 && Math.Abs(Top - y) < 4) shell.ShowDashboard();
            else shell.SaveOrbPosition((int)Left, (int)Top);
        }

        void ShowMenu()
        {
            var m = shell.MakeMenu();
            m.Items.Add(shell.Mi("Open Betta File Explorer", delegate { shell.ShowDashboard(); }));
            m.Items.Add(shell.Mi("Restore all files", delegate { shell.RestoreAll(); }));
            m.Items.Add(shell.Mi("Re-stash all restored files", delegate { shell.RestashAll(); }));
            m.Items.Add(shell.Mi("Open vault folder", delegate { shell.OpenVault(); }));
            m.Items.Add(shell.Mi("Quit", delegate { shell.Quit(); }));
            m.IsOpen = true;
        }

        public void SetProgress(double? frac)
        {
            if (frac == null) { ring.Visibility = Visibility.Collapsed; return; }
            ring.Visibility = Visibility.Visible;
            ring.Data = Shell.ArcGeometry(33, 33, 31, Math.Max(.02, Math.Min(1, frac.Value)));
            ring.Margin = new Thickness(0);
            ring.HorizontalAlignment = HorizontalAlignment.Center; ring.VerticalAlignment = VerticalAlignment.Center;
        }

        public void SetBadge(int n)
        {
            badge.Visibility = n > 0 ? Visibility.Visible : Visibility.Collapsed;
            badgeText.Text = n > 99 ? "99+" : n.ToString();
        }

        public void SetAccent(string hex) { glow.Fill = Look.B(hex); }
    }

    // ================= the app shell =================
    public class Shell
    {
        public Window Win;
        FrameworkElement root;
        public AppSettings Cfg;
        public VaultEngine Engine = new VaultEngine();
        ActivityLog log;
        FloatOrb orb;
        System.Windows.Forms.NotifyIcon tray;
        public AutoRouteWatcher Watcher;

        public void LogActivity(string kind, string text, long bytes)
        {
            if (log != null) log.Add(kind, text, bytes);
        }

        readonly ObservableCollection<FileItem> items = new ObservableCollection<FileItem>();
        readonly ObservableCollection<FileItem> scanItems = new ObservableCollection<FileItem>();
        ICollectionView view;
        int sortMode;
        string filter = "all";
        bool dark = true, backdropOn, refreshing, busy, shotMode;
        string page = "library";
        CancellationTokenSource cts, scanCts;
        OpContext curCtx;
        DispatcherTimer opTimer, dropHideTimer;
        List<string> lastBatch = new List<string>();
        Action dialogOk;
        string vaultError;

        public bool IsBusy { get { return busy; } }

        T F<T>(string name) where T : class { return (T)root.FindName(name); }

        // ---------- setup ----------
        public Shell(bool shot)
        {
            shotMode = shot;
            Cfg = Store.Load<AppSettings>(Paths.SettingsFile);
            if (Cfg.scan_folders == null) Cfg.scan_folders = new List<string>();
            log = new ActivityLog();
            if (Cfg.scan_folders.Count == 0) Cfg.scan_folders = DefaultScanFolders();

            Stream xs = Assembly.GetExecutingAssembly().GetManifestResourceStream("main.xaml");
            using (var sr = new StreamReader(xs)) root = (FrameworkElement)XamlReader.Parse(sr.ReadToEnd());

            var wa = SystemParameters.WorkArea;
            double ww = Math.Min(1200, wa.Width - 60), wh = Math.Min(800, wa.Height - 50);
            Win = new Window
            {
                Title = "Betta File Explorer", Width = ww, Height = wh, MinWidth = Math.Min(900, ww), MinHeight = Math.Min(560, wh),
                Left = wa.Left + (wa.Width - ww) / 2, Top = wa.Top + (wa.Height - wh) / 2,
                WindowStartupLocation = WindowStartupLocation.Manual, WindowStyle = WindowStyle.None,
                Background = Brushes.Transparent, AllowDrop = true, UseLayoutRounding = true,
                SnapsToDevicePixels = true
            };
            try { Win.Icon = AppIcon.Frame(); } catch { }
            WindowChrome.SetWindowChrome(Win, new WindowChrome
            {
                CaptionHeight = 44, ResizeBorderThickness = new Thickness(6), GlassFrameThickness = new Thickness(-1),
                CornerRadius = new CornerRadius(0), UseAeroCaptionButtons = false
            });
            WindowChrome.SetIsHitTestVisibleInChrome(F<UIElement>("Lights"), true);
            WindowChrome.SetIsHitTestVisibleInChrome(F<UIElement>("BtnPalette"), true);

            Win.Content = root;
            Win.SourceInitialized += delegate { ApplyBackdrop(); };
            Win.Closing += OnClosing;
            Win.Activated += delegate { if (!shotMode && !busy && (DateTime.Now - lastRefresh).TotalSeconds > 4) Refresh(); };

            ApplyTheme();
            WireUi();
            InitVault();
            BuildSwatches();
            LoadSettingsUi();
            Refresh();
            if (!shotMode)
            {
                SetupTray();
                try { Watcher = new AutoRouteWatcher(this); } catch { }
            }
            Microsoft.Win32.SystemEvents.UserPreferenceChanged += delegate { Win.Dispatcher.BeginInvoke(new Action(delegate { if (Cfg.theme == "system") ApplyTheme(); })); };
        }

        List<string> DefaultScanFolders()
        {
            string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            string desk = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            var all = new[] {
                Path.Combine(desk, "Downloaded Media"), Path.Combine(desk, "CapCut Materials"),
                Path.Combine(home, "Videos"), Path.Combine(home, "Downloads"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"CapCut\Videos")
            };
            return all.Where(Directory.Exists).ToList();
        }

        void InitVault()
        {
            string v = string.IsNullOrEmpty(Cfg.custom_vault_path) ? Paths.DefaultVault : Cfg.custom_vault_path;
            try { Engine.SetVault(v); vaultError = null; }
            catch (Exception ex)
            {
                vaultError = ex.Message;
                Engine.VaultPath = v;
                Win.Loaded += delegate { Toast("Couldn't open the vault folder — pick another in Settings.", true); };
            }
        }

        public void SaveCfg() { Store.Save(Paths.SettingsFile, Cfg); }

        // ---------- theme / glass ----------
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int size);
        [DllImport("shell32.dll")] static extern void SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string id);

        public static void SetAppId() { try { SetCurrentProcessExplicitAppUserModelID("Betta.FileExplorer.App"); } catch { } }

        bool SystemDark()
        {
            try
            {
                object v = Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1);
                return v != null && (int)v == 0;
            }
            catch { return true; }
        }

        void ApplyBackdrop()
        {
            if (shotMode) { backdropOn = true; ApplyTheme(); return; }
            try
            {
                IntPtr h = new WindowInteropHelper(Win).Handle;
                var src = HwndSource.FromHwnd(h);
                if (src != null && src.CompositionTarget != null) src.CompositionTarget.BackgroundColor = Colors.Transparent;
                int round = 2; DwmSetWindowAttribute(h, 33, ref round, 4);
                int d = dark ? 1 : 0; DwmSetWindowAttribute(h, 20, ref d, 4);
                int type = Cfg.glass == "mica" ? 2 : (Cfg.glass == "off" ? 1 : 3);
                int hr = DwmSetWindowAttribute(h, 38, ref type, 4);
                backdropOn = hr == 0 && Cfg.glass != "off";
            }
            catch { backdropOn = false; }
            ApplyTheme();
        }

        void SetRes(string k, string hex) { root.Resources[k] = Look.B(hex); }

        public void ApplyTheme()
        {
            dark = Cfg.theme == "dark" || (Cfg.theme != "light" && SystemDark());
            string acc; if (!Look.Accents.TryGetValue(Cfg.accent ?? "blue", out acc)) acc = Look.Accents["blue"];
            if (dark)
            {
                SetRes("Tint", backdropOn ? "#8C141418" : "#FF1C1C21");
                SetRes("SidebarTint", backdropOn ? "#4D000000" : "#FF26262B");
                SetRes("Surface", "#14FFFFFF"); SetRes("SurfaceHover", "#24FFFFFF"); SetRes("SurfaceStrong", "#2CFFFFFF");
                SetRes("Stroke", "#1CFFFFFF"); SetRes("TextPri", "#F5F5F7"); SetRes("TextSec", "#B8EBEBF5"); SetRes("TextTer", "#80EBEBF5");
                SetRes("SegOn", "#5A636366"); SetRes("SwitchOff", "#59787880"); SetRes("ScrollThumb", "#55FFFFFF"); SetRes("MenuBg", "#FA25252A");
            }
            else
            {
                SetRes("Tint", backdropOn ? "#99F2F2F7" : "#FFF2F2F7");
                SetRes("SidebarTint", backdropOn ? "#66FFFFFF" : "#FFE9E9EF");
                SetRes("Surface", "#A6FFFFFF"); SetRes("SurfaceHover", "#D9FFFFFF"); SetRes("SurfaceStrong", "#1F000000");
                SetRes("Stroke", "#14000000"); SetRes("TextPri", "#1D1D1F"); SetRes("TextSec", "#9A3C3C43"); SetRes("TextTer", "#733C3C43");
                SetRes("SegOn", "#FFFFFFFF"); SetRes("SwitchOff", "#33787880"); SetRes("ScrollThumb", "#55000000"); SetRes("MenuBg", "#F7FFFFFF");
            }
            SetRes("Accent", acc);
            Color ac = Look.C(acc); ac.A = 0x33; var soft = new SolidColorBrush(ac); soft.Freeze(); root.Resources["AccentSoft"] = soft;
            if (orb != null) orb.SetAccent(acc);
            try
            {
                IntPtr h = new WindowInteropHelper(Win).Handle;
                if (h != IntPtr.Zero) { int d = dark ? 1 : 0; DwmSetWindowAttribute(h, 20, ref d, 4); }
            }
            catch { }
            if (page == "insights") UpdateInsights();
        }

        // ---------- wiring ----------
        void WireUi()
        {
            // traffic lights
            WireLight("LightClose", "", delegate { Win.Close(); });
            WireLight("LightMin", "", delegate { Win.WindowState = WindowState.Minimized; });
            WireLight("LightMax", "", delegate { Win.WindowState = Win.WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized; });

            // nav
            F<RadioButton>("NavLibrary").Checked += delegate { if (!navSync) ShowPage("library"); };
            F<RadioButton>("NavScan").Checked += delegate { if (!navSync) ShowPage("scan"); };
            F<RadioButton>("NavInsights").Checked += delegate { if (!navSync) ShowPage("insights"); };
            F<RadioButton>("NavActivity").Checked += delegate { if (!navSync) ShowPage("activity"); };
            F<RadioButton>("NavSettings").Checked += delegate { if (!navSync) ShowPage("settings"); };
            F<RadioButton>("NavHelp").Checked += delegate { if (!navSync) ShowPage("help"); };
            F<Button>("BtnPalette").Click += delegate { TogglePalette(); };
            F<Button>("BtnOrb").Click += delegate { ShowOrb(); };
            F<Button>("BtnDriveWeb").Click += delegate { OpenWebDrive(); };

            // library
            view = CollectionViewSource.GetDefaultView(items);
            view.Filter = FilterItem;
            F<ListBox>("FileList").ItemsSource = view;
            ApplySort();
            F<Button>("BtnAddFiles").Click += delegate { PickFiles(); };
            F<Button>("BtnAddFolder").Click += delegate { PickFolder(); };
            F<TextBox>("SearchBox").TextChanged += delegate
            {
                F<TextBlock>("SearchHint").Visibility = F<TextBox>("SearchBox").Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed;
                view.Refresh(); UpdateEmpty();
            };
            SetFilter("FltAll", "all"); SetFilter("FltVault", "vault"); SetFilter("FltDisk", "disk"); SetFilter("FltMissing", "missing");
            F<Button>("BtnSort").Click += delegate { sortMode = (sortMode + 1) % 4; ApplySort(); };
            F<CheckBox>("ChkAll").Click += delegate
            {
                bool on = F<CheckBox>("ChkAll").IsChecked == true;
                foreach (FileItem it in view.Cast<FileItem>()) it.IsChecked = on;
                UpdateSelCount();
            };
            var list = F<ListBox>("FileList");
            list.SelectionChanged += delegate { UpdateInspector(); UpdateSelCount(); };
            list.MouseDoubleClick += delegate
            {
                var s = list.SelectedItem as FileItem;
                if (s == null) return;
                if (s.State == VaultState.InVault) RestoreItems(new[] { s });
                else OpenTarget(s);
            };
            list.ContextMenu = null;
            list.PreviewMouseRightButtonDown += delegate(object o, MouseButtonEventArgs e)
            {
                DependencyObject d = e.OriginalSource as DependencyObject;
                while (d != null && !(d is ListBoxItem)) d = (d is Visual) ? VisualTreeHelper.GetParent(d) : LogicalTreeHelper.GetParent(d);
                var lbi = d as ListBoxItem;
                if (lbi != null && !lbi.IsSelected) { list.SelectedItems.Clear(); lbi.IsSelected = true; }
            };
            list.PreviewMouseRightButtonUp += delegate(object o, MouseButtonEventArgs e) { ShowRowMenu(); };

            F<Button>("BtnAutoRoute").Click += delegate { RunAutoRoute(); };
            F<Button>("BtnProject").Click += delegate { ShowProjectMenu(); };
            F<Button>("BtnPackageZip").Click += delegate
            {
                var d = new System.Windows.Forms.FolderBrowserDialog
                {
                    Description = "Select a folder or project to package into a clean .zip for Google Drive or sharing",
                    ShowNewFolderButton = false
                };
                if (d.ShowDialog() == System.Windows.Forms.DialogResult.OK)
                {
                    string dir = d.SelectedPath;
                    Toast("Packaging folder into ZIP: " + System.IO.Path.GetFileName(dir) + "...");
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        try
                        {
                            string zipPath = SmartRouter.PackageProject(dir);
                            Win.Dispatcher.BeginInvoke(new Action(delegate
                            {
                                Toast("✓ ZIP ready: " + System.IO.Path.GetFileName(zipPath));
                                RevealFile(zipPath, System.IO.Path.GetDirectoryName(zipPath));
                            }));
                        }
                        catch (Exception ex)
                        {
                            Win.Dispatcher.BeginInvoke(new Action(delegate
                            {
                                Toast("Packaging error: " + ex.Message, true);
                            }));
                        }
                    });
                }
            };
            F<Button>("BtnSyncObsidian").Click += delegate
            {
                Toast("Syncing Obsidian notes to Git repository...");
                ThreadPool.QueueUserWorkItem(delegate
                {
                    var res = SmartRouter.SyncObsidianToGit();
                    bool ok = res.ContainsKey("ok") && (bool)res["ok"];
                    string msg = res.ContainsKey("message") ? Convert.ToString(res["message"]) : (res.ContainsKey("error") ? Convert.ToString(res["error"]) : "Sync complete");
                    Win.Dispatcher.BeginInvoke(new Action(delegate
                    {
                        Toast(msg, !ok);
                    }));
                });
            };
            F<Button>("BtnHermes").Click += delegate
            {
                var h = SmartRouter.GetHermesStatus();
                var obs = SmartRouter.ScanObsidianVault();
                string vPath = obs.ContainsKey("vault_path") ? Convert.ToString(obs["vault_path"]) : "";
                int count = obs.ContainsKey("total_notes") ? Convert.ToInt32(obs["total_notes"]) : 0;
                string hStat = Convert.ToString(h["status"]);
                string vps = Convert.ToString(h["server_vps"]);

                string msg = "ElevEden Hermes Agent Architecture:\n" +
                             "• Server VPS: " + vps + "\n" +
                             "• Gateway Status: " + hStat + "\n" +
                             "• Primary Model: Gemini 3.5 Flash / Flash Lite (Multimodal)\n\n" +
                             "Obsidian Vault Integration:\n" +
                             "• Vault Path: " + vPath + "\n" +
                             "• Total Markdown Notes: " + count + "\n" +
                             "• Smart Connections (.smart-env) & Agents: Active\n\n" +
                             "Click 'Open Vault' to inspect notes or bridge them with Hermes.";

                ShowDialog("🤖 ElevEden Hermes Agent & Obsidian Vault", msg, "Open Vault", "Close", delegate
                {
                    try
                    {
                        if (Directory.Exists(vPath))
                            Process.Start("explorer.exe", "\"" + vPath + "\"");
                    }
                    catch { }
                });
            };
            F<Button>("BtnRestoreSel").Click += delegate { RestoreItems(Targets()); };
            F<Button>("BtnRestashSel").Click += delegate { RestashItems(Targets()); };
            F<Button>("BtnRestoreAll").Click += delegate { RestoreAll(); };
            F<Button>("BtnRestashAll").Click += delegate { RestashAll(); };
            F<Button>("BtnRemove").Click += delegate { RemoveItems(Targets()); };
            F<Button>("BtnUndo").Click += delegate { Undo(); };
            F<Button>("BtnRefresh").Click += delegate { Refresh(); Toast("Refreshed"); };

            F<Button>("InspClose").Click += delegate { list.SelectedItem = null; };
            F<Button>("InspRestore").Click += delegate { RestoreItems(Selected()); };
            F<Button>("InspRestash").Click += delegate { RestashItems(Selected()); };
            F<Button>("InspShowVault").Click += delegate { var s = Selected().FirstOrDefault(); if (s != null) RevealFile(Path.Combine(Engine.VaultPath, s.Key), Engine.VaultPath); };
            F<Button>("InspShowOrig").Click += delegate { var s = Selected().FirstOrDefault(); if (s != null) RevealFile(s.OriginalPath, Path.GetDirectoryName(s.OriginalPath)); };

            // scan
            F<ListBox>("ScanList").ItemsSource = scanItems;
            F<Button>("BtnScanNow").Click += delegate { RunScan(); };
            F<Button>("BtnScanAddFolder").Click += delegate
            {
                var d = new System.Windows.Forms.FolderBrowserDialog { Description = "Choose a folder to watch for big media files" };
                if (d.ShowDialog() == System.Windows.Forms.DialogResult.OK && !Cfg.scan_folders.Contains(d.SelectedPath)) { Cfg.scan_folders.Add(d.SelectedPath); SaveCfg(); BuildChips(); }
            };
            WireMin("Min10", 10); WireMin("Min50", 50); WireMin("Min100", 100); WireMin("Min500", 500); WireMin("Min1000", 1000);
            F<CheckBox>("ScanAll").Click += delegate
            {
                bool on = F<CheckBox>("ScanAll").IsChecked == true;
                foreach (FileItem it in scanItems) it.IsChecked = on;
                UpdateScanSummary();
            };
            F<Button>("BtnScanVault").Click += delegate
            {
                var chosen = scanItems.Where(i => i.IsChecked).Select(i => i.Path).ToList();
                if (chosen.Count == 0) { Toast("Tick the files you want to move first."); return; }
                AddPaths(chosen);
                foreach (var it in scanItems.Where(i => i.IsChecked).ToList()) scanItems.Remove(it);
                UpdateScanSummary();
            };
            BuildChips();

            // activity
            F<Button>("BtnClearLog").Click += delegate { log.Clear(); UpdateActivity(); };

            // settings
            F<Button>("SetBrowse").Click += delegate
            {
                var d = new System.Windows.Forms.FolderBrowserDialog { Description = "Choose your cloud vault folder (inside Google Drive, OneDrive, Dropbox…)", ShowNewFolderButton = true };
                if (d.ShowDialog() == System.Windows.Forms.DialogResult.OK) ChangeVault(d.SelectedPath);
            };
            F<Button>("SetOpenVault").Click += delegate { OpenVault(); };
            F<Button>("SetCopyPath").Click += delegate { try { Clipboard.SetText(Engine.VaultPath); Toast("Vault path copied"); } catch { } };
            F<Button>("SetResetVault").Click += delegate { ChangeVault(null); };
            WireRadio("ThemeSystem", delegate { Cfg.theme = "system"; ApplyTheme(); SaveCfg(); });
            WireRadio("ThemeLight", delegate { Cfg.theme = "light"; ApplyTheme(); SaveCfg(); });
            WireRadio("ThemeDark", delegate { Cfg.theme = "dark"; ApplyTheme(); SaveCfg(); });
            WireRadio("GlassAcrylic", delegate { Cfg.glass = "acrylic"; ApplyBackdrop(); SaveCfg(); });
            WireRadio("GlassMica", delegate { Cfg.glass = "mica"; ApplyBackdrop(); SaveCfg(); });
            WireRadio("GlassOff", delegate { Cfg.glass = "off"; ApplyBackdrop(); SaveCfg(); });
            F<CheckBox>("TglKeep").Click += delegate { Cfg.keep_cloud_copy = F<CheckBox>("TglKeep").IsChecked == true; SaveCfg(); };
            F<CheckBox>("TglConfirm").Click += delegate { Cfg.confirm_remove = F<CheckBox>("TglConfirm").IsChecked == true; SaveCfg(); };
            F<CheckBox>("TglFloat").Click += delegate { Cfg.start_as_float = F<CheckBox>("TglFloat").IsChecked == true; SaveCfg(); };
            F<CheckBox>("TglAutoRoute").Click += delegate
            {
                bool enabled = F<CheckBox>("TglAutoRoute").IsChecked == true;
                Cfg.auto_route_downloads = enabled;
                if (Watcher != null) Watcher.IsEnabled = enabled;
                SaveCfg();
                Toast(enabled ? "⚡ Auto-routing downloads: Enabled" : "Auto-routing downloads: Disabled");
            };
            F<CheckBox>("TglKeepLocal").Click += delegate
            {
                bool enabled = F<CheckBox>("TglKeepLocal").IsChecked == true;
                Cfg.keep_local_on_route = enabled;
                SaveCfg();
                Toast(enabled ? "Safe Tether: Keeping local file for editing while syncing to vault" : "Auto-Routing: Moving file directly to cloud vault to free local space");
            };
            F<Button>("BtnSetProjectDrl").Click += delegate { SetActiveProject("DRL"); };
            F<Button>("BtnSetProjectLnr").Click += delegate { SetActiveProject("LNR"); };
            F<Button>("BtnSetProjectRkb").Click += delegate { SetActiveProject("RKB"); };
            F<Button>("BtnSetProjectBnd").Click += delegate { SetActiveProject("BND"); };
            F<Button>("BtnSetProjectEvs").Click += delegate { SetActiveProject("EVS"); };
            F<Button>("BtnSetProjectJlt").Click += delegate { SetActiveProject("JLT"); };
            F<Button>("BtnSetProjectEed").Click += delegate { SetActiveProject("EED"); };
            F<Button>("BtnSetProjectNone").Click += delegate { SetActiveProject(null); };

            F<Button>("BtnBrowseLocalRoute").Click += delegate
            {
                var d = new System.Windows.Forms.FolderBrowserDialog
                {
                    Description = "Choose local destination directory for organized client folders",
                    ShowNewFolderButton = true
                };
                if (d.ShowDialog() == System.Windows.Forms.DialogResult.OK)
                {
                    Cfg.local_route_target = d.SelectedPath;
                    SaveCfg();
                    UpdateLocalRouteUi();
                    Toast("Local destination set to: " + d.SelectedPath);
                }
            };
            F<Button>("BtnOpenLocalRoute").Click += delegate
            {
                string p = Cfg.local_route_target ?? Paths.DefaultLocalDestination;
                try
                {
                    Directory.CreateDirectory(p);
                    System.Diagnostics.Process.Start("explorer.exe", p);
                }
                catch { }
            };
            WireRadio("RouteModeLocal", delegate { Cfg.route_destination_mode = "local"; SaveCfg(); Toast("Routing Destination: Local Folders Only"); });
            WireRadio("RouteModeBoth", delegate { Cfg.route_destination_mode = "both"; SaveCfg(); Toast("Routing Destination: Local Folders + Cloud Vault Backup"); });
            WireRadio("RouteModeCloud", delegate { Cfg.route_destination_mode = "cloud"; SaveCfg(); Toast("Routing Destination: Cloud Vault Only"); });

            F<CheckBox>("TglAiRouting").Click += delegate
            {
                bool enabled = F<CheckBox>("TglAiRouting").IsChecked == true;
                Cfg.enable_ai_routing = enabled;
                SaveCfg();
                Toast(enabled ? "⚡ AI Vision & Audio Routing: Enabled" : "AI Routing: Disabled");
            };
            F<Button>("BtnSaveApiKey").Click += delegate
            {
                string key = (F<TextBox>("TxtApiKey").Text ?? "").Trim();
                Cfg.gemini_api_key = string.IsNullOrEmpty(key) ? null : key;
                Cfg.enable_ai_routing = !string.IsNullOrEmpty(key);
                F<CheckBox>("TglAiRouting").IsChecked = Cfg.enable_ai_routing;
                SaveCfg();
                UpdateApiKeyUi();
                Toast(!string.IsNullOrEmpty(key) ? "✓ API key saved! AI Smart Probe active." : "API key removed.");
            };
            F<Button>("BtnTestApiKey").Click += delegate
            {
                string key = (F<TextBox>("TxtApiKey").Text ?? "").Trim();
                if (string.IsNullOrEmpty(key)) key = Cfg != null ? Cfg.gemini_api_key : null;
                if (string.IsNullOrEmpty(key))
                {
                    Toast("Please paste an API key first.");
                    return;
                }
                F<TextBlock>("TxtApiStatus").Text = "Testing connection with Gemini 1.5 Flash...";
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try
                    {
                        string testUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=" + key;
                        var http = (System.Net.HttpWebRequest)System.Net.WebRequest.Create(testUrl);
                        http.Method = "POST";
                        http.ContentType = "application/json";
                        http.Timeout = 6000;
                        string body = "{\"contents\":[{\"parts\":[{\"text\":\"ping\"}]}]}";
                        byte[] b = System.Text.Encoding.UTF8.GetBytes(body);
                        http.ContentLength = b.Length;
                        using (var s = http.GetRequestStream()) s.Write(b, 0, b.Length);
                        using (var resp = http.GetResponse())
                        {
                            Win.Dispatcher.BeginInvoke(new Action(delegate
                            {
                                F<TextBlock>("TxtApiStatus").Text = "✓ Connection verified! Gemini 3.5 Flash is ready for multimodal routing.";
                                Toast("✓ Gemini API key is valid and working!");
                            }));
                        }
                    }
                    catch (Exception ex)
                    {
                        Win.Dispatcher.BeginInvoke(new Action(delegate
                        {
                            F<TextBlock>("TxtApiStatus").Text = "⚠ Verification failed: " + ex.Message;
                            Toast("⚠ Could not connect with this key. Check the key and try again.");
                        }));
                    }
                });
            };

            // progress + dialog
            F<Button>("OpCancel").Click += delegate { if (cts != null) cts.Cancel(); F<Button>("OpCancel").IsEnabled = false; };
            F<Button>("DlgOk").Click += delegate { var a = dialogOk; HideDialog(); if (a != null) a(); };
            F<Button>("DlgCancel").Click += delegate { HideDialog(); };

            // palette
            var pb = F<TextBox>("PalBox");
            pb.TextChanged += delegate { F<TextBlock>("PalHint").Visibility = pb.Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed; BuildPalette(); };
            pb.PreviewKeyDown += delegate(object o, KeyEventArgs e)
            {
                var pl = F<ListBox>("PalList");
                if (e.Key == Key.Down) { pl.SelectedIndex = Math.Min(pl.Items.Count - 1, pl.SelectedIndex + 1); pl.ScrollIntoView(pl.SelectedItem); e.Handled = true; }
                else if (e.Key == Key.Up) { pl.SelectedIndex = Math.Max(0, pl.SelectedIndex - 1); pl.ScrollIntoView(pl.SelectedItem); e.Handled = true; }
                else if (e.Key == Key.Enter) { RunPaletteItem(pl.SelectedItem as PalItem); e.Handled = true; }
            };
            F<ListBox>("PalList").PreviewMouseLeftButtonUp += delegate(object o, MouseButtonEventArgs e) { RunPaletteItem(F<ListBox>("PalList").SelectedItem as PalItem); };
            F<Grid>("PaletteLayer").MouseLeftButtonDown += delegate(object o, MouseButtonEventArgs e) { if (e.OriginalSource == F<Grid>("PaletteLayer")) HidePalette(); };

            // drag & drop anywhere
            dropHideTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(120) };
            dropHideTimer.Tick += delegate { dropHideTimer.Stop(); SetDropState(false); };
            Win.PreviewDragEnter += OnDragIn;
            Win.PreviewDragOver += OnDragIn;
            Win.PreviewDragLeave += delegate { dropHideTimer.Stop(); dropHideTimer.Start(); };
            Win.PreviewDrop += delegate(object o, DragEventArgs e)
            {
                dropHideTimer.Stop(); SetDropState(false);
                string[] files = e.Data.GetData(DataFormats.FileDrop) as string[];
                if (files != null) AddPaths(files);
                e.Handled = true;
            };

            Win.PreviewKeyDown += OnKey;
        }

        void WireLight(string name, string glyph, Action click)
        {
            var b = F<Border>(name);
            var t = new TextBlock { Text = glyph, FontFamily = new FontFamily("Segoe Fluent Icons, Segoe MDL2 Assets"), FontSize = 7, Foreground = Look.B("#99000000"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Opacity = 0, IsHitTestVisible = false };
            b.Child = t;
            b.MouseEnter += delegate { foreach (var n in new[] { "LightClose", "LightMin", "LightMax" }) ((TextBlock)F<Border>(n).Child).Opacity = 1; };
            b.MouseLeave += delegate { foreach (var n in new[] { "LightClose", "LightMin", "LightMax" }) ((TextBlock)F<Border>(n).Child).Opacity = 0; };
            b.MouseLeftButtonUp += delegate { click(); };
            var pnl = F<StackPanel>("Lights");
            pnl.MouseEnter += delegate { foreach (var n in new[] { "LightClose", "LightMin", "LightMax" }) ((TextBlock)F<Border>(n).Child).Opacity = 1; };
            pnl.MouseLeave += delegate { foreach (var n in new[] { "LightClose", "LightMin", "LightMax" }) ((TextBlock)F<Border>(n).Child).Opacity = 0; };
        }

        void SetFilter(string name, string key)
        {
            F<RadioButton>(name).Checked += delegate { filter = key; if (view != null) { view.Refresh(); UpdateEmpty(); } };
        }

        void WireMin(string name, int mb)
        {
            F<RadioButton>(name).Checked += delegate { Cfg.min_scan_mb = mb; SaveCfg(); };
        }

        void WireRadio(string name, Action a)
        {
            F<RadioButton>(name).Checked += delegate { if (!loadingUi) a(); };
        }

        bool loadingUi, navSync;
        void LoadSettingsUi()
        {
            loadingUi = true;
            F<RadioButton>(Cfg.theme == "light" ? "ThemeLight" : Cfg.theme == "dark" ? "ThemeDark" : "ThemeSystem").IsChecked = true;
            F<RadioButton>(Cfg.glass == "mica" ? "GlassMica" : Cfg.glass == "off" ? "GlassOff" : "GlassAcrylic").IsChecked = true;
            F<CheckBox>("TglKeep").IsChecked = Cfg.keep_cloud_copy;
            F<CheckBox>("TglConfirm").IsChecked = Cfg.confirm_remove;
            F<CheckBox>("TglFloat").IsChecked = Cfg.start_as_float;
            int mb = Cfg.min_scan_mb;
            F<RadioButton>(mb <= 10 ? "Min10" : mb <= 50 ? "Min50" : mb <= 100 ? "Min100" : mb <= 500 ? "Min500" : "Min1000").IsChecked = true;
            F<CheckBox>("TglAutoRoute").IsChecked = Cfg.auto_route_downloads;
            F<CheckBox>("TglKeepLocal").IsChecked = Cfg.keep_local_on_route;
            F<CheckBox>("TglAiRouting").IsChecked = Cfg.enable_ai_routing;
            string rMode = Cfg.route_destination_mode ?? "both";
            F<RadioButton>(rMode == "local" ? "RouteModeLocal" : rMode == "cloud" ? "RouteModeCloud" : "RouteModeBoth").IsChecked = true;
            UpdateVaultUi();
            UpdateProjectUi();
            UpdateLocalRouteUi();
            UpdateApiKeyUi();
            loadingUi = false;
        }

        void UpdateLocalRouteUi()
        {
            var txt = F<TextBlock>("SetLocalRoutePath");
            if (txt != null && Cfg != null)
            {
                txt.Text = string.IsNullOrEmpty(Cfg.local_route_target) ? Paths.DefaultLocalDestination : Cfg.local_route_target;
            }
        }

        void UpdateApiKeyUi()
        {
            var txt = F<TextBox>("TxtApiKey");
            var stat = F<TextBlock>("TxtApiStatus");
            if (txt != null && Cfg != null)
            {
                txt.Text = Cfg.gemini_api_key ?? "";
            }
            if (stat != null && Cfg != null)
            {
                if (!string.IsNullOrEmpty(Cfg.gemini_api_key))
                {
                    string masked = Cfg.gemini_api_key.Length > 8 ? Cfg.gemini_api_key.Substring(0, 6) + "..." : Cfg.gemini_api_key;
                    stat.Text = "✓ Configured (" + masked + ") · Multimodal 1-second frame & audio probe ready.";
                }
                else
                {
                    stat.Text = "No API key configured. Enter your Gemini API key above to enable AI vision routing.";
                }
            }
        }

        void UpdateVaultUi()
        {
            F<TextBlock>("SetVaultPath").Text = Engine.VaultPath;
            F<TextBlock>("SetVaultInfo").Text = vaultError != null ? "⚠ " + vaultError : (Cfg.custom_vault_path == null || Cfg.custom_vault_path == "" ? "Default location" : "Custom location");
        }

        public void SetActiveProject(string proj)
        {
            Cfg.active_project = string.IsNullOrWhiteSpace(proj) ? null : proj.Trim();
            SaveCfg();
            UpdateProjectUi();
            Toast(string.IsNullOrEmpty(Cfg.active_project) ? "Active project cleared" : "Active project set to: " + Cfg.active_project);
        }

        public void UpdateProjectUi()
        {
            string p = Cfg != null ? Cfg.active_project : null;
            var btn = F<Button>("BtnProject");
            if (btn != null)
            {
                btn.Content = string.IsNullOrEmpty(p) ? "🏷️ Project: None" : "🏷️ Project: " + p;
            }
            var desc = F<TextBlock>("SetProjectDesc");
            if (desc != null)
            {
                desc.Text = string.IsNullOrEmpty(p)
                    ? "Current: None (files routed by category rules)"
                    : "Current: " + p + " (files are auto-named and stored in " + p + " folder)";
            }
        }

        void ShowProjectMenu()
        {
            var btn = F<Button>("BtnProject");
            var m = new ContextMenu();
            string cur = Cfg != null ? Cfg.active_project : null;

            m.Items.Add(Mi("🎬 Switch to LNR (Equipment & Haulage)" + (cur == "LNR" ? "  ✓" : ""), delegate { SetActiveProject("LNR"); }));
            m.Items.Add(Mi("📦 Switch to DRL (DreLorde Distributors)" + (cur == "DRL" ? "  ✓" : ""), delegate { SetActiveProject("DRL"); }));
            m.Items.Add(Mi("🚚 Switch to RKB (RKB Couriers)" + (cur == "RKB" ? "  ✓" : ""), delegate { SetActiveProject("RKB"); }));
            m.Items.Add(Mi("🎉 Switch to BND (Bendeani's Events)" + (cur == "BND" ? "  ✓" : ""), delegate { SetActiveProject("BND"); }));
            m.Items.Add(Mi("🎨 Switch to EVS (Evolve Signs)" + (cur == "EVS" ? "  ✓" : ""), delegate { SetActiveProject("EVS"); }));
            m.Items.Add(Mi("🚗 Switch to JLT (Jamark Transport)" + (cur == "JLT" ? "  ✓" : ""), delegate { SetActiveProject("JLT"); }));
            m.Items.Add(Mi("🚀 Switch to EED (ElevEden Brand)" + (cur == "EED" ? "  ✓" : ""), delegate { SetActiveProject("EED"); }));
            m.Items.Add(Mi("❌ Clear Project (None)" + (string.IsNullOrEmpty(cur) ? "  ✓" : ""), delegate { SetActiveProject(null); }));
            m.Items.Add(new Separator());

            bool keepOn = Cfg != null && Cfg.keep_local_on_route;
            m.Items.Add(Mi(keepOn ? "🛡️ Keep Local Copy (Editing Mode): On" : "⚡ Direct Vault Move (Free Space): On", delegate
            {
                bool next = !keepOn;
                Cfg.keep_local_on_route = next;
                SaveCfg();
                LoadSettingsUi();
                Toast(next ? "Safe Tether: Files stay local for editing while backing up" : "Direct Move: Files moved to vault to free disk immediately");
            }));

            bool autoOn = Watcher != null && Watcher.IsEnabled;
            m.Items.Add(Mi(autoOn ? "⚡ Real-Time Auto-Routing: Active" : "⏸️ Real-Time Auto-Routing: Paused", delegate
            {
                bool next = !autoOn;
                Cfg.auto_route_downloads = next;
                if (Watcher != null) Watcher.IsEnabled = next;
                SaveCfg();
                LoadSettingsUi();
                Toast(next ? "⚡ Real-time auto-routing activated" : "⏸️ Real-time auto-routing paused");
            }));

            m.PlacementTarget = btn;
            m.Placement = System.Windows.Controls.Primitives.PlacementMode.Bottom;
            m.IsOpen = true;
        }

        void BuildSwatches()
        {
            var host = F<StackPanel>("AccentSwatches");
            host.Children.Clear();
            foreach (var kv in Look.Accents)
            {
                string name = kv.Key;
                var dot = new Border { Width = 26, Height = 26, CornerRadius = new CornerRadius(13), Background = Look.B(kv.Value), Margin = new Thickness(5, 0, 0, 0), Cursor = Cursors.Hand, BorderThickness = new Thickness(2.5), BorderBrush = Brushes.Transparent, ToolTip = name, Tag = name };
                dot.MouseLeftButtonUp += delegate { Cfg.accent = name; SaveCfg(); ApplyTheme(); MarkSwatches(); };
                host.Children.Add(dot);
            }
            MarkSwatches();
        }

        void MarkSwatches()
        {
            foreach (Border b in F<StackPanel>("AccentSwatches").Children)
                b.BorderBrush = (string)b.Tag == Cfg.accent ? (Brush)root.Resources["TextPri"] : Brushes.Transparent;
        }

        // ---------- pages ----------
        UIElement PageEl(string p)
        {
            switch (p)
            {
                case "scan": return F<UIElement>("PageScan");
                case "insights": return F<UIElement>("PageInsights");
                case "activity": return F<UIElement>("PageActivity");
                case "settings": return F<UIElement>("PageSettings");
                case "help": return F<UIElement>("PageHelp");
                default: return F<UIElement>("PageLibrary");
            }
        }

        public void ShowPage(string p)
        {
            if (page != p || shotMode)
            {
                foreach (var n in new[] { "library", "scan", "insights", "activity", "settings", "help" }) PageEl(n).Visibility = Visibility.Collapsed;
            }
            page = p;
            var el = PageEl(p);
            el.Visibility = Visibility.Visible;
            if (!shotMode)
            {
                el.Opacity = 0;
                el.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(260)));
                var tt = el.RenderTransform as TranslateTransform;
                if (tt != null) tt.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(16, 0, TimeSpan.FromMilliseconds(320)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } });
            }
            string nav = p == "scan" ? "NavScan" : p == "insights" ? "NavInsights" : p == "activity" ? "NavActivity" : p == "settings" ? "NavSettings" : p == "help" ? "NavHelp" : "NavLibrary";
            navSync = true; F<RadioButton>(nav).IsChecked = true; navSync = false;
            if (p == "insights") UpdateInsights();
            if (p == "activity") UpdateActivity();
            if (p == "scan") UpdateScanSummary();
            if (p == "settings") UpdateVaultUi();
        }

        // ---------- data ----------
        DateTime lastRefresh = DateTime.MinValue;

        public void Refresh()
        {
            if (refreshing) return;
            refreshing = true;
            ThreadPool.QueueUserWorkItem(delegate
            {
                List<SnapRow> rows;
                try { rows = Engine.Snapshot(); } catch { rows = new List<SnapRow>(); }
                Win.Dispatcher.BeginInvoke(new Action(delegate { ApplyRows(rows); refreshing = false; lastRefresh = DateTime.Now; }));
            });
        }

        FileItem MakeItem(string path, string key, long size, DateTime date, VaultState st)
        {
            string name = System.IO.Path.GetFileName(path);
            string ext = System.IO.Path.GetExtension(path);
            string kind = Util.KindOf(ext);
            string kc = Look.KindColor(kind);
            var it = new FileItem
            {
                Key = key, Name = name, Folder = System.IO.Path.GetDirectoryName(path) ?? "", Path = path, OriginalPath = path, Kind = kind,
                Glyph = Look.KindGlyph(kind), KindBrush = Look.B(kc), KindSoft = Look.Soft(kc), Size = size, SizeText = Util.FormatSize(size),
                Date = date, DateText = date == DateTime.MinValue ? "" : Util.Ago(date), State = st
            };
            string sc, st2;
            switch (st)
            {
                case VaultState.InVault: sc = "#30D158"; st2 = "In Vault"; break;
                case VaultState.OnDisk: sc = "#0A84FF"; st2 = "Restored"; break;
                case VaultState.Both: sc = "#FF9F0A"; st2 = "Vault + Disk"; break;
                default: sc = "#FF453A"; st2 = "Missing"; break;
            }
            it.StatusText = st2; it.StatusBrush = Look.B(sc); it.StatusSoft = Look.Soft(sc);
            return it;
        }

        void ApplyRows(List<SnapRow> rows)
        {
            var checkedKeys = new HashSet<string>(items.Where(i => i.IsChecked).Select(i => i.Key));
            var selKeys = new HashSet<string>(F<ListBox>("FileList").SelectedItems.Cast<FileItem>().Select(i => i.Key));
            items.Clear();
            foreach (var r in rows)
            {
                var it = MakeItem(r.OriginalPath, r.Key, r.Size, Util.ParseDate(r.StashedAt), r.State);
                it.IsChecked = checkedKeys.Contains(r.Key);
                it.PropertyChanged += delegate { UpdateSelCount(); };
                items.Add(it);
            }
            var lb = F<ListBox>("FileList");
            foreach (var it in items) if (selKeys.Contains(it.Key)) lb.SelectedItems.Add(it);
            UpdateStats(); UpdateEmpty(); UpdateSelCount(); UpdateInspector();
            if (page == "insights") UpdateInsights();
        }

        bool FilterItem(object o)
        {
            var it = (FileItem)o;
            if (filter == "vault" && it.State != VaultState.InVault && it.State != VaultState.Both) return false;
            if (filter == "disk" && it.State != VaultState.OnDisk && it.State != VaultState.Both) return false;
            if (filter == "missing" && it.State != VaultState.Missing) return false;
            string q = F<TextBox>("SearchBox").Text.Trim();
            if (q.Length > 0)
            {
                foreach (string part in q.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries))
                {
                    if (it.Name.IndexOf(part, StringComparison.OrdinalIgnoreCase) < 0 && it.Folder.IndexOf(part, StringComparison.OrdinalIgnoreCase) < 0 && it.Kind.IndexOf(part, StringComparison.OrdinalIgnoreCase) < 0)
                        return false;
                }
            }
            return true;
        }

        void ApplySort()
        {
            view.SortDescriptions.Clear();
            string label; string prop; ListSortDirection dir;
            switch (sortMode)
            {
                case 1: label = "Oldest first"; prop = "Date"; dir = ListSortDirection.Ascending; break;
                case 2: label = "Largest first"; prop = "Size"; dir = ListSortDirection.Descending; break;
                case 3: label = "Name A–Z"; prop = "Name"; dir = ListSortDirection.Ascending; break;
                default: label = "Newest first"; prop = "Date"; dir = ListSortDirection.Descending; break;
            }
            // sort on fields via a custom comparer (fields, not properties)
            var lcv = view as ListCollectionView;
            if (lcv != null) lcv.CustomSort = new ItemComparer(sortMode);
            F<Button>("BtnSort").Content = "↕  " + label;
        }

        class ItemComparer : System.Collections.IComparer
        {
            readonly int mode;
            public ItemComparer(int m) { mode = m; }
            public int Compare(object a, object b)
            {
                var x = (FileItem)a; var y = (FileItem)b;
                switch (mode)
                {
                    case 1: return x.Date.CompareTo(y.Date);
                    case 2: return y.Size.CompareTo(x.Size);
                    case 3: return string.Compare(x.Name, y.Name, StringComparison.CurrentCultureIgnoreCase);
                    default: return y.Date.CompareTo(x.Date);
                }
            }
        }

        void UpdateEmpty()
        {
            bool none = view.Cast<object>().Count() == 0;
            F<UIElement>("LibEmpty").Visibility = none ? Visibility.Visible : Visibility.Collapsed;
            if (none)
            {
                bool tracked = items.Count > 0;
                F<TextBlock>("EmptyTitle").Text = tracked ? "No matches" : "Your vault is empty";
                F<TextBlock>("EmptyBody").Text = tracked ? "Try a different search or filter." : "Drop files above, or run a Smart Scan to find big media.";
            }
        }

        void UpdateStats()
        {
            long freed = items.Where(i => i.State == VaultState.InVault).Sum(i => i.Size);
            int total = items.Count;
            int waiting = items.Count(i => i.State == VaultState.Both || i.State == VaultState.OnDisk);
            F<TextBlock>("LibSub").Text = total == 0 ? "Nothing vaulted yet" : total + (total == 1 ? " file" : " files") + " · " + Util.FormatSize(freed) + " freed from this PC";
            F<TextBlock>("SideFreed").Text = Util.FormatSize(freed);
            try
            {
                var di = new DriveInfo(System.IO.Path.GetPathRoot(Environment.GetFolderPath(Environment.SpecialFolder.System)));
                double used = 1.0 - (double)di.AvailableFreeSpace / di.TotalSize;
                F<ProgressBar>("SideBar").Value = used * 100;
                F<TextBlock>("SideDisk").Text = Util.FormatSize(di.AvailableFreeSpace) + " free of " + Util.FormatSize(di.TotalSize);
            }
            catch { }
            F<TextBlock>("BrandSub").Text = Engine.VaultPath != null ? System.IO.Path.GetFileName(Engine.VaultPath.TrimEnd('\\')) : "Cloud media vault";
            if (orb != null) orb.SetBadge(waiting);
            F<Button>("BtnUndo").IsEnabled = lastBatch.Count > 0;
        }

        List<FileItem> Selected() { return F<ListBox>("FileList").SelectedItems.Cast<FileItem>().ToList(); }

        List<FileItem> Targets()
        {
            var c = items.Where(i => i.IsChecked).ToList();
            return c.Count > 0 ? c : Selected();
        }

        void UpdateSelCount()
        {
            int c = items.Count(i => i.IsChecked);
            int s = F<ListBox>("FileList").SelectedItems.Count;
            F<TextBlock>("SelCount").Text = c > 0 ? c + " checked" : s > 0 ? s + " selected" : "";
        }

        void UpdateInspector()
        {
            var sel = Selected();
            var box = F<Border>("Inspector");
            if (sel.Count != 1) { box.Visibility = Visibility.Collapsed; return; }
            var it = sel[0];
            bool wasHidden = box.Visibility != Visibility.Visible;
            box.Visibility = Visibility.Visible;
            F<TextBlock>("InspName").Text = it.Name;
            F<TextBlock>("InspGlyph").Text = it.Glyph; F<TextBlock>("InspGlyph").Foreground = it.KindBrush;
            F<TextBlock>("InspStatus").Text = it.StatusText; F<TextBlock>("InspStatus").Foreground = it.StatusBrush;
            F<Border>("InspChip").Background = it.StatusSoft;
            F<TextBlock>("InspSize").Text = it.SizeText + " · " + it.Kind;
            F<TextBlock>("InspOrig").Text = it.OriginalPath;
            F<TextBlock>("InspDate").Text = it.Date == DateTime.MinValue ? "—" : it.Date.ToString("MMM d, yyyy  h:mm tt");
            F<Button>("InspRestore").IsEnabled = it.State == VaultState.InVault;
            F<Button>("InspRestash").IsEnabled = it.State == VaultState.Both || it.State == VaultState.OnDisk;
            F<Button>("InspShowVault").IsEnabled = it.State == VaultState.InVault || it.State == VaultState.Both;
            F<Button>("InspShowOrig").IsEnabled = true;
            var img = F<Image>("InspImage");
            img.Source = null;
            if (it.Kind == "Image" && it.Size < 30L * 1024 * 1024 && !shotMode)
            {
                string src = File.Exists(it.OriginalPath) ? it.OriginalPath : System.IO.Path.Combine(Engine.VaultPath, it.Key);
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try
                    {
                        if (!File.Exists(src)) return;
                        var bi = new BitmapImage();
                        bi.BeginInit(); bi.CacheOption = BitmapCacheOption.OnLoad; bi.DecodePixelWidth = 560;
                        bi.UriSource = new Uri(src); bi.EndInit(); bi.Freeze();
                        Win.Dispatcher.BeginInvoke(new Action(delegate { var s2 = Selected(); if (s2.Count == 1 && s2[0] == it) img.Source = bi; }));
                    }
                    catch { }
                });
            }
            if (wasHidden && !shotMode)
            {
                box.Opacity = 0;
                box.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220)));
            }
        }

        public void OpenTarget(FileItem it)
        {
            if (it == null) return;
            try
            {
                string target = File.Exists(it.OriginalPath) ? it.OriginalPath : System.IO.Path.Combine(Engine.VaultPath, it.Key);
                if (File.Exists(target))
                {
                    Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
                }
                else
                {
                    Toast("File not found on disk or vault: " + it.Name, true);
                }
            }
            catch (Exception ex)
            {
                Toast("Could not open: " + ex.Message, true);
            }
        }

        public void RunAutoRoute()
        {
            string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            string desktop = System.IO.Path.Combine(home, "Desktop");
            string downloads = System.IO.Path.Combine(home, "Downloads");

            var candidates = new List<string>();
            var scannedDirs = new[] { desktop, downloads };
            string project = Cfg != null ? Cfg.active_project : null;

            foreach (var d in scannedDirs)
            {
                if (!Directory.Exists(d)) continue;
                try
                {
                    foreach (var f in Directory.GetFiles(d))
                    {
                        if (SmartRouter.IsSafetyShielded(f)) continue;

                        string ext = Path.GetExtension(f);
                        bool isMedia = Util.KindOf(ext) != "Other";
                        var r = SmartRouter.FindRule(f);
                        var comp = SmartRouter.FindCompany(f, project);
                        if (r != null || comp != null || isMedia || (!string.IsNullOrEmpty(project) && d.EndsWith("Downloads", StringComparison.OrdinalIgnoreCase)))
                        {
                            candidates.Add(f);
                        }
                    }
                }
                catch { }
            }

            if (candidates.Count == 0)
            {
                Toast("No files in Desktop or Downloads match routing rules right now.");
                return;
            }

            long totalBytes = 0;
            foreach (var f in candidates)
            {
                try { totalBytes += new FileInfo(f).Length; } catch { }
            }

            bool keepLocal = Cfg != null && Cfg.keep_local_on_route;
            string destMode = Cfg != null ? (Cfg.route_destination_mode ?? "both") : "both";
            string localTarget = Cfg != null ? Cfg.local_route_target : null;
            string apiKey = (Cfg != null && Cfg.enable_ai_routing) ? Cfg.gemini_api_key : null;

            string targetDesc = !string.IsNullOrEmpty(project)
                ? "Project '" + project + "' & 7 company profiles"
                : "7 company profiles (DRL, LNR, RKB, BND, EVS, JLT, EED)";

            string dialogTitle = "⚡ Auto-Route " + candidates.Count + " files?";
            string modeExplain;
            string opTitle;
            if (destMode == "local")
            {
                dialogTitle = "⚡ Route " + candidates.Count + " files to Local Folders?";
                modeExplain = "Files will be standardized and sorted directly into your local client directories (" + (localTarget ?? Paths.DefaultLocalDestination) + ") organized by Client Name, Media Type, and AI Multimodal Vision/Audio data.";
                opTitle = "⚡ Auto-routing to local client directories";
            }
            else if (destMode == "both")
            {
                dialogTitle = "⚡ Route " + candidates.Count + " files (Local + Cloud Vault)?";
                modeExplain = "Files will be sorted into local client folders (" + (localTarget ?? Paths.DefaultLocalDestination) + ") by Name, Type, and AI data AND backed up to your Google Drive Cloud Vault for safe tethering.";
                opTitle = "⚡ Routing to local folders & backing up to cloud vault";
            }
            else
            {
                dialogTitle = "⚡ Auto-Route " + candidates.Count + " files to Cloud Vault?";
                modeExplain = keepLocal
                    ? "Files will be standardized and backed up to Google Drive with 1-click restore tethers, while keeping your local files in place for editing."
                    : "Files will be standardized, backed up to Google Drive, and deleted locally to free C: drive space immediately.";
                opTitle = "⚡ Auto-routing to cloud vault";
            }

            ShowDialog(dialogTitle,
                "Found " + candidates.Count + " files (" + Util.FormatSize(totalBytes) + ") in Desktop & Downloads matching " + targetDesc + ".\n\n" + modeExplain,
                "Auto-Route Now", "Cancel", delegate
                {
                    RunOp(opTitle, delegate(OpContext ctx)
                    {
                        var opRes = new OpResult();
                        foreach (var f in candidates)
                        {
                            ctx.Token.ThrowIfCancellationRequested();
                            if (!File.Exists(f)) continue;

                            if (destMode == "local")
                            {
                                var lr = SmartRouter.RouteLocal(f, localTarget, project, apiKey, move: !keepLocal);
                                if (lr.Ok)
                                {
                                    opRes.Ok++;
                                    try { opRes.Bytes += new FileInfo(lr.DestinationPath).Length; } catch { }
                                    opRes.Keys.Add(lr.DestinationPath);
                                }
                                else
                                {
                                    opRes.Failed++;
                                    opRes.Errors.Add(Path.GetFileName(f) + ": " + lr.Error);
                                }
                            }
                            else if (destMode == "both")
                            {
                                var lr = SmartRouter.RouteLocal(f, localTarget, project, apiKey, move: true);
                                if (lr.Ok)
                                {
                                    string sub = SmartRouter.ResolveSubfolder(lr.DestinationPath, project);
                                    var subR = Engine.Stash(new[] { lr.DestinationPath }, ctx, sub, keepLocal: true);
                                    opRes.Ok += subR.Ok;
                                    opRes.Failed += subR.Failed;
                                    opRes.Bytes += subR.Bytes;
                                    opRes.Keys.AddRange(subR.Keys);
                                    opRes.Errors.AddRange(subR.Errors);
                                }
                                else
                                {
                                    opRes.Failed++;
                                    opRes.Errors.Add(Path.GetFileName(f) + ": " + lr.Error);
                                }
                            }
                            else // cloud
                            {
                                string dir = Path.GetDirectoryName(f);
                                string oldName = Path.GetFileName(f);
                                string newName = SmartRouter.FormatFileName(oldName, project);
                                string finalPath = f;

                                if (!string.Equals(oldName, newName, StringComparison.OrdinalIgnoreCase))
                                {
                                    string target = Path.Combine(dir, newName);
                                    target = AutoRouteWatcher.GetUniqueLocalPath(target);
                                    try { File.Move(f, target); finalPath = target; } catch { finalPath = f; }
                                }

                                string sub = SmartRouter.ResolveSubfolder(finalPath, project);
                                var subR = Engine.Stash(new[] { finalPath }, ctx, sub, keepLocal);
                                opRes.Ok += subR.Ok;
                                opRes.Failed += subR.Failed;
                                opRes.Bytes += subR.Bytes;
                                opRes.Keys.AddRange(subR.Keys);
                                opRes.Errors.AddRange(subR.Errors);
                            }
                        }
                        return opRes;
                    }, delegate(OpResult r)
                    {
                        if (destMode == "cloud" && !keepLocal) { Cfg.lifetime_freed += r.Bytes; SaveCfg(); }
                        if (r.Ok > 0)
                        {
                            lastBatch = r.Keys.ToList();
                            string tag = !string.IsNullOrEmpty(project) ? "[" + project + "] " : "";
                            string logMsg;
                            if (destMode == "local")
                                logMsg = "Auto-routed locally " + tag + r.Ok + (r.Ok == 1 ? " file" : " files");
                            else if (destMode == "both")
                                logMsg = "Auto-routed (Local + Cloud) " + tag + r.Ok + (r.Ok == 1 ? " file" : " files");
                            else
                                logMsg = keepLocal
                                    ? "Auto-routed & tethered " + tag + r.Ok + (r.Ok == 1 ? " file" : " files")
                                    : "Auto-routed " + tag + r.Ok + (r.Ok == 1 ? " file" : " files");
                            log.Add("route", logMsg, r.Bytes);
                        }

                        string reportDesc;
                        if (destMode == "local")
                            reportDesc = "Organized " + r.Ok + " files into local client folders (" + (localTarget ?? Paths.DefaultLocalDestination) + ")";
                        else if (destMode == "both")
                            reportDesc = "Organized locally in " + (localTarget ?? Paths.DefaultLocalDestination) + " and backed up to Google Drive vault.";
                        else
                            reportDesc = keepLocal
                                ? "Backed up " + Util.FormatSize(r.Bytes) + " to cloud (Local files kept for editing)"
                                : "Freed " + Util.FormatSize(r.Bytes) + " from C: drive";

                        Report(r, "⚡ Auto-routed", reportDesc);
                    });
                });
        }

        // ---------- operations ----------
        public void AddPaths(IEnumerable<string> paths)
        {
            var list = paths.ToList();
            if (list.Count == 0) return;
            RunOp("Moving to your cloud vault", delegate(OpContext ctx) { return Engine.Stash(list, ctx); }, delegate(OpResult r)
            {
                Cfg.lifetime_freed += r.Bytes; SaveCfg();
                if (r.Ok > 0) { lastBatch = r.Keys.ToList(); log.Add("stash", "Vaulted " + r.Ok + (r.Ok == 1 ? " file" : " files"), r.Bytes); }
                Report(r, "Vaulted", "Freed " + Util.FormatSize(r.Bytes) + " from this PC");
            });
        }

        void RestoreItems(IEnumerable<FileItem> sel)
        {
            var keys = sel.Where(i => i.State == VaultState.InVault || i.State == VaultState.Both).Select(i => i.Key).ToList();
            if (keys.Count == 0) { Toast("Nothing to restore — pick files that are in the vault."); return; }
            bool remove = !Cfg.keep_cloud_copy;
            RunOp("Restoring to original locations", delegate(OpContext ctx) { return Engine.Restore(keys, remove, ctx); }, delegate(OpResult r)
            {
                if (r.Ok > 0) log.Add("restore", "Restored " + r.Ok + (r.Ok == 1 ? " file" : " files"), r.Bytes);
                Report(r, "Restored", Util.FormatSize(r.Bytes) + " back on disk");
            });
        }

        public void RestoreAll()
        {
            var sel = items.Where(i => i.State == VaultState.InVault).ToList();
            if (sel.Count == 0) { Toast("All files are already on disk."); return; }
            ShowDialog("Restore all " + sel.Count + " files?", "This copies " + Util.FormatSize(sel.Sum(i => i.Size)) + " back to the original locations. Make sure you have enough free disk space.", "Restore All", "Cancel", delegate { RestoreItems(sel); });
        }

        void RestashItems(IEnumerable<FileItem> sel)
        {
            var keys = sel.Where(i => i.State == VaultState.Both || i.State == VaultState.OnDisk).Select(i => i.Key).ToList();
            if (keys.Count == 0) { Toast("Nothing to free — no restored files selected."); return; }
            RunOp("Freeing local disk space", delegate(OpContext ctx) { return Engine.ReStash(keys, ctx); }, delegate(OpResult r)
            {
                Cfg.lifetime_freed += r.Bytes; SaveCfg();
                if (r.Ok > 0) log.Add("restash", "Re-stashed " + r.Ok + (r.Ok == 1 ? " file" : " files"), r.Bytes);
                Report(r, "Re-stashed", "Freed " + Util.FormatSize(r.Bytes) + " from this PC");
            });
        }

        public void RestashAll()
        {
            var sel = items.Where(i => i.State == VaultState.Both || i.State == VaultState.OnDisk).ToList();
            if (sel.Count == 0) { Toast("No restored files are waiting to be re-stashed."); return; }
            RestashItems(sel);
        }

        void Undo()
        {
            if (lastBatch.Count == 0) { Toast("Nothing to undo."); return; }
            var keys = lastBatch.ToList();
            ShowDialog("Undo last add?", "Puts " + keys.Count + (keys.Count == 1 ? " file" : " files") + " back where " + (keys.Count == 1 ? "it was" : "they were") + " and removes " + (keys.Count == 1 ? "it" : "them") + " from the vault.", "Undo", "Cancel", delegate
            {
                lastBatch = new List<string>();
                RunOp("Undoing", delegate(OpContext ctx) { return Engine.Restore(keys, true, ctx); }, delegate(OpResult r)
                {
                    if (r.Ok > 0) log.Add("undo", "Undid vaulting of " + r.Ok + (r.Ok == 1 ? " file" : " files"), r.Bytes);
                    Report(r, "Restored", "Everything is back where it was");
                });
            });
        }

        void RemoveItems(IEnumerable<FileItem> sel)
        {
            var keys = sel.Select(i => i.Key).ToList();
            if (keys.Count == 0) { Toast("Pick the entries you want to stop tracking."); return; }
            Action doIt = delegate
            {
                Engine.RemoveEntries(keys);
                log.Add("remove", "Stopped tracking " + keys.Count + (keys.Count == 1 ? " entry" : " entries"), 0);
                Toast("Removed " + keys.Count + (keys.Count == 1 ? " entry" : " entries") + " from tracking");
                Refresh();
            };
            if (Cfg.confirm_remove) ShowDialog("Stop tracking " + keys.Count + (keys.Count == 1 ? " file?" : " files?"), "The files themselves are not deleted — they just won't show up in your library any more.", "Remove", "Cancel", doIt);
            else doIt();
        }

        void Report(OpResult r, string verb, string detail)
        {
            if (r.Cancelled) Toast("Cancelled · " + r.Ok + " done");
            else if (r.Ok > 0 && r.Failed == 0) Toast(verb + " " + r.Ok + (r.Ok == 1 ? " file" : " files") + " · " + detail);
            else if (r.Ok == 0 && r.Failed == 0) Toast("Nothing needed doing.");
            if (r.Failed > 0)
            {
                ShowDialog(r.Ok + " done, " + r.Failed + " need attention", string.Join("\n\n", r.Errors.Take(12).ToArray()) + (r.Errors.Count > 12 ? "\n\n…and " + (r.Errors.Count - 12) + " more" : ""), "OK", null, null);
                log.Add("error", r.Failed + " file(s) had problems", 0);
            }
            Refresh();
            if (page == "activity") UpdateActivity();
        }

        void RunOp(string title, Func<OpContext, OpResult> work, Action<OpResult> done)
        {
            if (busy) { Toast("Hold on — another job is still running."); return; }
            if (vaultError != null) { Toast("The vault folder isn't available — check Settings.", true); return; }
            busy = true;
            cts = new CancellationTokenSource();
            var ctx = new OpContext { Token = cts.Token };
            curCtx = ctx;
            var pill = F<Border>("ProgressPill");
            F<TextBlock>("OpTitle").Text = title; F<TextBlock>("OpPct").Text = "0%"; F<ProgressBar>("OpBar").Value = 0; F<TextBlock>("OpDetail").Text = "Getting ready…";
            F<Button>("OpCancel").IsEnabled = true;
            pill.Visibility = Visibility.Visible;
            if (!shotMode)
            {
                pill.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220)));
                var tt = new TranslateTransform(0, 24); pill.RenderTransform = tt;
                tt.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(24, 0, TimeSpan.FromMilliseconds(300)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } });
            }
            if (opTimer == null) { opTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(120) }; opTimer.Tick += OnOpTick; }
            opTimer.Start();
            Task.Factory.StartNew(delegate
            {
                OpResult r;
                try { r = work(ctx); }
                catch (Exception ex) { r = new OpResult(); r.Failed = 1; r.Errors.Add(ex.Message); }
                return r;
            }).ContinueWith(delegate(Task<OpResult> t)
            {
                Win.Dispatcher.BeginInvoke(new Action(delegate
                {
                    busy = false; opTimer.Stop();
                    F<Border>("ProgressPill").Visibility = Visibility.Collapsed;
                    if (orb != null) orb.SetProgress(null);
                    done(t.Result);
                }));
            });
        }

        void OnOpTick(object s, EventArgs e)
        {
            var c = curCtx; if (c == null) return;
            double frac = c.TotalBytes > 0 ? (double)Interlocked.Read(ref c.DoneBytes) / c.TotalBytes : (c.Count > 0 ? (double)c.Index / c.Count : 0);
            frac = Math.Max(0, Math.Min(1, frac));
            F<ProgressBar>("OpBar").Value = frac * 100;
            F<TextBlock>("OpPct").Text = (int)(frac * 100) + "%";
            double secs = (DateTime.UtcNow - c.Started).TotalSeconds;
            long done = Interlocked.Read(ref c.DoneBytes);
            string speed = secs > 1 && done > 0 ? Util.FormatSize((long)(done / secs)) + "/s" : "";
            string eta = "";
            if (secs > 2 && frac > .02 && frac < 1) { double rem = secs / frac - secs; eta = rem < 90 ? "about " + (int)rem + " s left" : "about " + (int)(rem / 60 + .5) + " min left"; }
            string cnt = c.Count > 0 ? "File " + Math.Min(c.Index, c.Count) + " of " + c.Count : c.Phase;
            F<TextBlock>("OpDetail").Text = string.Join("  ·  ", new[] { cnt, c.Current, speed, eta }.Where(x => !string.IsNullOrEmpty(x)).ToArray());
            if (orb != null) orb.SetProgress(frac);
        }

        // ---------- smart scan ----------
        void BuildChips()
        {
            var host = F<WrapPanel>("ScanChips");
            host.Children.Clear();
            foreach (string f in Cfg.scan_folders.ToList())
            {
                string folder = f;
                var chip = new Border { CornerRadius = new CornerRadius(14), Background = (Brush)root.Resources["SurfaceStrong"], Padding = new Thickness(12, 5, 6, 5), Margin = new Thickness(0, 0, 8, 8), ToolTip = folder };
                var sp = new StackPanel { Orientation = Orientation.Horizontal };
                sp.Children.Add(new TextBlock { Text = System.IO.Path.GetFileName(folder.TrimEnd('\\')), VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 6, 0) });
                var x = new TextBlock { Text = "", FontFamily = new FontFamily("Segoe Fluent Icons, Segoe MDL2 Assets"), FontSize = 10, Foreground = (Brush)root.Resources["TextSec"], Cursor = Cursors.Hand, Padding = new Thickness(5), VerticalAlignment = VerticalAlignment.Center };
                x.MouseLeftButtonUp += delegate { Cfg.scan_folders.Remove(folder); SaveCfg(); BuildChips(); };
                sp.Children.Add(x);
                chip.Child = sp;
                host.Children.Add(chip);
            }
            if (Cfg.scan_folders.Count == 0)
                host.Children.Add(new TextBlock { Text = "No folders yet — add one to start scanning.", Foreground = (Brush)root.Resources["TextTer"] });
        }

        void RunScan()
        {
            if (scanCts != null) scanCts.Cancel();
            scanCts = new CancellationTokenSource();
            var token = scanCts.Token;
            scanItems.Clear();
            F<UIElement>("ScanEmpty").Visibility = Visibility.Visible;
            F<TextBlock>("ScanEmptyTitle").Text = "Scanning…";
            F<TextBlock>("ScanEmptyBody").Text = "Looking through " + Cfg.scan_folders.Count + " folders";
            F<Button>("BtnScanNow").IsEnabled = false;
            long min = (long)Cfg.min_scan_mb * 1024 * 1024;
            var folders = Cfg.scan_folders.ToList();
            string vault = Engine.VaultPath;
            Task.Factory.StartNew(delegate { return VaultEngine.Scan(folders, min, vault, token); }, token).ContinueWith(delegate(Task<List<ScanHit>> t)
            {
                Win.Dispatcher.BeginInvoke(new Action(delegate
                {
                    F<Button>("BtnScanNow").IsEnabled = true;
                    if (t.IsCanceled || t.IsFaulted) { F<TextBlock>("ScanEmptyTitle").Text = "Scan stopped"; return; }
                    foreach (var h in t.Result)
                    {
                        var it = MakeItem(h.Path, h.Path, h.Size, h.Modified, VaultState.OnDisk);
                        it.IsChecked = false;
                        it.PropertyChanged += delegate { UpdateScanSummary(); };
                        scanItems.Add(it);
                    }
                    F<TextBlock>("ScanEmptyTitle").Text = "Nothing big found";
                    F<TextBlock>("ScanEmptyBody").Text = "Your watched folders look tidy. Try a lower size limit.";
                    UpdateScanSummary();
                }));
            });
        }

        void UpdateScanSummary()
        {
            F<UIElement>("ScanEmpty").Visibility = scanItems.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            long all = scanItems.Sum(i => i.Size);
            var chosen = scanItems.Where(i => i.IsChecked).ToList();
            F<TextBlock>("ScanSummary").Text = scanItems.Count == 0 ? "No results yet" : scanItems.Count + " found · " + Util.FormatSize(all) + " reclaimable" + (chosen.Count > 0 ? " · " + chosen.Count + " selected (" + Util.FormatSize(chosen.Sum(i => i.Size)) + ")" : "");
            F<Button>("BtnScanVault").IsEnabled = chosen.Count > 0;
        }

        // ---------- insights / activity ----------
        public static Geometry ArcGeometry(double cx, double cy, double r, double frac)
        {
            double a = Math.Min(359.9, frac * 360.0);
            double rad = (a - 90) * Math.PI / 180.0;
            var fig = new PathFigure { StartPoint = new Point(cx, cy - r) };
            fig.Segments.Add(new ArcSegment(new Point(cx + r * Math.Cos(rad), cy + r * Math.Sin(rad)), new Size(r, r), 0, a > 180, SweepDirection.Clockwise, true));
            var g = new PathGeometry(); g.Figures.Add(fig); return g;
        }

        void UpdateInsights()
        {
            long freed = items.Where(i => i.State == VaultState.InVault).Sum(i => i.Size);
            long inCloud = items.Where(i => i.State == VaultState.InVault || i.State == VaultState.Both).Sum(i => i.Size);
            F<TextBlock>("InsFreed").Text = Util.FormatSize(freed);
            F<TextBlock>("InsFreedSub").Text = "of " + Util.FormatSize(inCloud) + " safe in the cloud";
            F<TextBlock>("InsLife").Text = Util.FormatSize(Math.Max(Cfg.lifetime_freed, freed));
            F<TextBlock>("InsFiles").Text = items.Count.ToString();
            F<TextBlock>("InsFilesSub").Text = items.Count(i => i.State == VaultState.Both || i.State == VaultState.OnDisk) + " restored to disk";

            var vaulted = items.Where(i => i.State == VaultState.InVault || i.State == VaultState.Both).ToList();
            long total = Math.Max(1, vaulted.Sum(i => i.Size));
            var kinds = vaulted.GroupBy(i => i.Kind).Select(g => new { Kind = g.Key, Bytes = g.Sum(i => i.Size), Count = g.Count() }).OrderByDescending(g => g.Bytes).ToList();
            var stats = new List<KindStat>();
            foreach (var k in kinds)
                stats.Add(new KindStat { Label = k.Kind + "  ·  " + k.Count, Glyph = Look.KindGlyph(k.Kind), Brush = Look.B(Look.KindColor(k.Kind)), Percent = Math.Max(2, 100.0 * k.Bytes / total), SizeText = Util.FormatSize(k.Bytes) });
            F<ItemsControl>("KindBars").ItemsSource = stats;
            F<ItemsControl>("TopFiles").ItemsSource = vaulted.OrderByDescending(i => i.Size).Take(6).ToList();

            var host = F<Grid>("RingHost");
            host.Children.Clear();
            double frac = 0; string cap = "";
            try
            {
                var di = new DriveInfo(System.IO.Path.GetPathRoot(Environment.GetFolderPath(Environment.SpecialFolder.System)));
                frac = 1.0 - (double)di.AvailableFreeSpace / di.TotalSize;
                cap = Util.FormatSize(di.AvailableFreeSpace) + " free of " + Util.FormatSize(di.TotalSize) + "\n" + (di.Name);
            }
            catch { }
            var canvas = new Canvas { Width = 170, Height = 170 };
            canvas.Children.Add(new Ellipse { Width = 150, Height = 150, Stroke = (Brush)root.Resources["SurfaceStrong"], StrokeThickness = 14, Margin = new Thickness(10) });
            var arc = new WPath { Data = ArcGeometry(85, 85, 75, Math.Max(.01, frac)), Stroke = (Brush)root.Resources["Accent"], StrokeThickness = 14, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round };
            canvas.Children.Add(arc);
            host.Children.Add(canvas);
            var center = new StackPanel { VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center };
            center.Children.Add(new TextBlock { Text = (int)Math.Round(frac * 100) + "%", FontSize = 34, FontWeight = FontWeights.Bold, HorizontalAlignment = HorizontalAlignment.Center });
            center.Children.Add(new TextBlock { Text = "used", Foreground = (Brush)root.Resources["TextSec"], HorizontalAlignment = HorizontalAlignment.Center });
            host.Children.Add(center);
            F<TextBlock>("RingCaption").Text = cap;
            if (!shotMode)
                arc.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(600)));
        }

        void UpdateActivity()
        {
            var list = new List<ActItem>();
            lock (log.Data)
            {
                foreach (var a in log.Data.items)
                {
                    string c, g;
                    switch (a.kind)
                    {
                        case "stash": c = "#30D158"; g = ""; break;
                        case "restore": c = "#0A84FF"; g = ""; break;
                        case "restash": c = "#BF5AF2"; g = ""; break;
                        case "undo": c = "#FF9F0A"; g = ""; break;
                        case "error": c = "#FF453A"; g = ""; break;
                        default: c = "#8E8E93"; g = ""; break;
                    }
                    DateTime t = Util.ParseDate(a.time);
                    list.Add(new ActItem { Text = a.text, Detail = (a.bytes > 0 ? Util.FormatSize(a.bytes) + " · " : "") + t.ToString("MMM d, h:mm tt"), Ago = Util.Ago(t), Glyph = g, Brush = Look.B(c), Soft = Look.Soft(c) });
                }
            }
            F<ListBox>("ActList").ItemsSource = list;
            F<UIElement>("ActEmpty").Visibility = list.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        }

        // ---------- vault actions ----------
        void ChangeVault(string path)
        {
            if (busy) { Toast("Wait for the current job to finish first."); return; }
            Cfg.custom_vault_path = path;
            SaveCfg();
            InitVault();
            UpdateVaultUi();
            Refresh();
            Toast(vaultError == null ? "Vault set to " + System.IO.Path.GetFileName(Engine.VaultPath.TrimEnd('\\')) : "Couldn't use that folder", vaultError != null);
        }

        public void OpenVault()
        {
            try { Directory.CreateDirectory(Engine.VaultPath); Process.Start("explorer.exe", "\"" + Engine.VaultPath + "\""); }
            catch (Exception ex) { Toast(ex.Message, true); }
        }

        public void OpenWebDrive()
        {
            try { Process.Start("https://drive.google.com/drive/my-drive"); } catch { }
        }

        void RevealFile(string file, string fallbackDir)
        {
            try
            {
                if (File.Exists(file)) Process.Start("explorer.exe", "/select,\"" + file + "\"");
                else if (Directory.Exists(fallbackDir)) Process.Start("explorer.exe", "\"" + fallbackDir + "\"");
                else Toast("That location doesn't exist right now.", true);
            }
            catch (Exception ex) { Toast(ex.Message, true); }
        }

        void PickFiles()
        {
            var d = new Microsoft.Win32.OpenFileDialog { Multiselect = true, Title = "Choose media to send to your vault", Filter = "Media and projects|*.mp4;*.mov;*.mkv;*.avi;*.webm;*.m4v;*.mp3;*.wav;*.m4a;*.aac;*.png;*.jpg;*.jpeg;*.gif;*.webp;*.heic;*.psd;*.ccp;*.prproj|All files|*.*" };
            if (d.ShowDialog(Win) == true) AddPaths(d.FileNames);
        }

        void PickFolder()
        {
            var d = new System.Windows.Forms.FolderBrowserDialog { Description = "Choose a folder to move into your vault" };
            if (d.ShowDialog() == System.Windows.Forms.DialogResult.OK) AddPaths(new[] { d.SelectedPath });
        }

        void ShowRowMenu()
        {
            var sel = Selected();
            if (sel.Count == 0) return;
            var one = sel.Count == 1 ? sel[0] : null;
            var m = MakeMenu();
            if (one != null)
            {
                m.Items.Add(Mi("▶  Open file", delegate { OpenTarget(one); }));
                m.Items.Add(new Separator());
            }
            m.Items.Add(Mi("Restore to original place", delegate { RestoreItems(sel); }));
            m.Items.Add(Mi("Free local copy (re-stash)", delegate { RestashItems(sel); }));
            m.Items.Add(new Separator());
            if (one != null)
            {
                m.Items.Add(Mi("Show in vault folder", delegate { RevealFile(System.IO.Path.Combine(Engine.VaultPath, one.Key), Engine.VaultPath); }));
                m.Items.Add(Mi("Show original folder", delegate { RevealFile(one.OriginalPath, System.IO.Path.GetDirectoryName(one.OriginalPath)); }));
                m.Items.Add(Mi("Copy file name", delegate { try { Clipboard.SetText(one.Name); Toast("File name copied"); } catch { } }));
                m.Items.Add(Mi("Copy original path", delegate { try { Clipboard.SetText(one.OriginalPath); Toast("Path copied"); } catch { } }));
                m.Items.Add(Mi("Copy vault path", delegate { try { Clipboard.SetText(System.IO.Path.Combine(Engine.VaultPath, one.Key)); Toast("Path copied"); } catch { } }));
                var rule = SmartRouter.FindRule(one.OriginalPath ?? one.Name);
                if (rule != null)
                {
                    m.Items.Add(new Separator());
                    m.Items.Add(Mi("⚡ Rule: " + rule.Name + " (" + rule.Category + ")", delegate { Toast("Route: " + rule.Name + " -> " + rule.Subfolder); }));
                }
                m.Items.Add(new Separator());
            }
            m.Items.Add(Mi("Remove entry…", delegate { RemoveItems(sel); }));
            m.IsOpen = true;
        }

        public ContextMenu MakeMenu()
        {
            var m = new ContextMenu();
            m.Style = (Style)root.Resources["GlassMenu"];
            m.Resources = root.Resources;
            return m;
        }

        public MenuItem Mi(string header, Action click)
        {
            var mi = new MenuItem { Header = header, Style = (Style)root.Resources["GlassMenuItem"] };
            mi.Click += delegate { click(); };
            return mi;
        }

        // ---------- dialog / toast ----------
        void ShowDialog(string title, string body, string ok, string cancel, Action onOk)
        {
            F<TextBlock>("DlgTitle").Text = title; F<TextBlock>("DlgBody").Text = body;
            F<Button>("DlgOk").Content = ok;
            F<Button>("DlgCancel").Visibility = cancel == null ? Visibility.Collapsed : Visibility.Visible;
            if (cancel != null) F<Button>("DlgCancel").Content = cancel;
            dialogOk = onOk;
            var layer = F<Grid>("DialogLayer");
            layer.Visibility = Visibility.Visible;
            if (!shotMode)
            {
                layer.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(160)));
                var st = (ScaleTransform)F<Border>("DialogCard").RenderTransform;
                var an = new DoubleAnimation(.92, 1, TimeSpan.FromMilliseconds(260)) { EasingFunction = new BackEase { EasingMode = EasingMode.EaseOut, Amplitude = .35 } };
                st.BeginAnimation(ScaleTransform.ScaleXProperty, an); st.BeginAnimation(ScaleTransform.ScaleYProperty, an);
            }
        }

        void HideDialog() { F<Grid>("DialogLayer").Visibility = Visibility.Collapsed; }

        public void Toast(string text, bool error)
        {
            var host = F<StackPanel>("Toasts");
            while (host.Children.Count >= 3) host.Children.RemoveAt(0);
            var t = new Border
            {
                CornerRadius = new CornerRadius(20), Padding = new Thickness(16, 9, 18, 9), Margin = new Thickness(0, 6, 0, 0),
                Background = (Brush)root.Resources["MenuBg"], BorderBrush = (Brush)root.Resources["Stroke"], BorderThickness = new Thickness(1),
                Effect = new System.Windows.Media.Effects.DropShadowEffect { BlurRadius = 22, ShadowDepth = 5, Opacity = .35 }
            };
            var sp = new StackPanel { Orientation = Orientation.Horizontal };
            sp.Children.Add(new TextBlock { Text = error ? "" : "", FontFamily = new FontFamily("Segoe Fluent Icons, Segoe MDL2 Assets"), Foreground = error ? Look.B("#FF453A") : Look.B("#30D158"), VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 10, 0) });
            sp.Children.Add(new TextBlock { Text = text, VerticalAlignment = VerticalAlignment.Center, FontWeight = FontWeights.Medium });
            t.Child = sp;
            host.Children.Add(t);
            if (shotMode) return;
            t.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(200)));
            var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(error ? 5000 : 3200) };
            timer.Tick += delegate
            {
                timer.Stop();
                var fade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(300));
                fade.Completed += delegate { host.Children.Remove(t); };
                t.BeginAnimation(UIElement.OpacityProperty, fade);
            };
            timer.Start();
        }

        public void Toast(string text) { Toast(text, false); }

        // ---------- drag & drop ----------
        void OnDragIn(object s, DragEventArgs e)
        {
            if (!e.Data.GetDataPresent(DataFormats.FileDrop)) return;
            dropHideTimer.Stop();
            e.Effects = DragDropEffects.Copy; e.Handled = true;
            SetDropState(true);
        }

        bool dropShown;
        void SetDropState(bool on)
        {
            if (on == dropShown) return;
            dropShown = on;
            F<Border>("GlobalDrop").Visibility = on ? Visibility.Visible : Visibility.Collapsed;
            F<Border>("DropZone").Background = on ? (Brush)root.Resources["AccentSoft"] : (Brush)root.Resources["Surface"];
            F<TextBlock>("DropTitle").Text = on ? "Release to send to your vault" : "Drop media files or folders here";
        }

        // ---------- palette ----------
        void TogglePalette()
        {
            var l = F<Grid>("PaletteLayer");
            if (l.Visibility == Visibility.Visible) { HidePalette(); return; }
            l.Visibility = Visibility.Visible;
            F<TextBox>("PalBox").Text = "";
            BuildPalette();
            F<TextBox>("PalBox").Focus();
            if (!shotMode) l.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(140)));
        }

        public void OpenPaletteForShot() { TogglePalette(); }

        void HidePalette() { F<Grid>("PaletteLayer").Visibility = Visibility.Collapsed; }

        void BuildPalette()
        {
            string q = F<TextBox>("PalBox").Text.Trim();
            var cmds = new List<PalItem>
            {
                new PalItem { Glyph = "⚡", Title = "Auto-Route & Clean Desktop / Downloads", Hint = "Ctrl+R", Run = RunAutoRoute },
                new PalItem { Glyph = "", Title = "Add files to vault…", Hint = "Ctrl+O", Run = PickFiles },
                new PalItem { Glyph = "", Title = "Add folder to vault…", Run = PickFolder },
                new PalItem { Glyph = "", Title = "Run Smart Scan", Run = delegate { ShowPage("scan"); RunScan(); } },
                new PalItem { Glyph = "", Title = "Restore all files", Run = RestoreAll },
                new PalItem { Glyph = "", Title = "Re-stash all restored files", Run = RestashAll },
                new PalItem { Glyph = "", Title = "Undo last add", Hint = "Ctrl+Z", Run = Undo },
                new PalItem { Glyph = "", Title = "Open vault folder", Run = OpenVault },
                new PalItem { Glyph = "", Title = "Open Google Drive on the web", Run = OpenWebDrive },
                new PalItem { Glyph = "", Title = "Minimize to floating orb", Run = ShowOrb },
                new PalItem { Glyph = "", Title = "Toggle light / dark", Run = delegate { Cfg.theme = dark ? "light" : "dark"; SaveCfg(); ApplyTheme(); LoadSettingsUi(); } },
                new PalItem { Glyph = "", Title = "Go to Library", Hint = "Ctrl+1", Run = delegate { ShowPage("library"); } },
                new PalItem { Glyph = "", Title = "Go to Insights", Hint = "Ctrl+3", Run = delegate { ShowPage("insights"); } },
                new PalItem { Glyph = "", Title = "Go to Activity", Hint = "Ctrl+4", Run = delegate { ShowPage("activity"); } },
                new PalItem { Glyph = "", Title = "Open Settings", Hint = "Ctrl+5", Run = delegate { ShowPage("settings"); } },
                new PalItem { Glyph = "", Title = "Open Help & Guide", Hint = "F1 / Ctrl+6", Run = delegate { ShowPage("help"); } },
                new PalItem { Glyph = "", Title = "Refresh library", Hint = "F5", Run = Refresh }
            };
            var res = new List<PalItem>();
            foreach (var c in cmds) if (q.Length == 0 || c.Title.IndexOf(q, StringComparison.OrdinalIgnoreCase) >= 0) res.Add(c);
            if (q.Length > 0)
            {
                foreach (var f in items.Where(i => i.Name.IndexOf(q, StringComparison.OrdinalIgnoreCase) >= 0).Take(6))
                {
                    var file = f;
                    res.Add(new PalItem { Glyph = file.Glyph, Title = file.Name, Hint = file.StatusText, Run = delegate { ShowPage("library"); F<ListBox>("FileList").SelectedItem = file; F<ListBox>("FileList").ScrollIntoView(file); } });
                }
            }
            var pl = F<ListBox>("PalList");
            pl.ItemsSource = res;
            if (res.Count > 0) pl.SelectedIndex = 0;
        }

        void RunPaletteItem(PalItem p)
        {
            if (p == null) return;
            HidePalette();
            Win.Dispatcher.BeginInvoke(new Action(delegate { p.Run(); }));
        }

        // ---------- keyboard ----------
        void OnKey(object s, KeyEventArgs e)
        {
            bool ctrl = (Keyboard.Modifiers & ModifierKeys.Control) != 0;
            bool typing = Keyboard.FocusedElement is TextBox;
            if (e.Key == Key.Escape)
            {
                if (F<Grid>("DialogLayer").Visibility == Visibility.Visible) { HideDialog(); e.Handled = true; }
                else if (F<Grid>("PaletteLayer").Visibility == Visibility.Visible) { HidePalette(); e.Handled = true; }
                else if (F<Border>("Inspector").Visibility == Visibility.Visible) { F<ListBox>("FileList").SelectedItem = null; e.Handled = true; }
                return;
            }
            if (F<Grid>("PaletteLayer").Visibility == Visibility.Visible && !(ctrl && e.Key == Key.K)) return;
            if (ctrl && e.Key == Key.K) { TogglePalette(); e.Handled = true; }
            else if (ctrl && e.Key == Key.R && !typing) { RunAutoRoute(); e.Handled = true; }
            else if (ctrl && e.Key == Key.O) { PickFiles(); e.Handled = true; }
            else if (ctrl && e.Key == Key.F) { ShowPage("library"); F<TextBox>("SearchBox").Focus(); F<TextBox>("SearchBox").SelectAll(); e.Handled = true; }
            else if (ctrl && e.Key == Key.Z && !typing) { Undo(); e.Handled = true; }
            else if (e.Key == Key.F5) { Refresh(); e.Handled = true; }
            else if (ctrl && e.Key == Key.D1) { ShowPage("library"); e.Handled = true; }
            else if (ctrl && e.Key == Key.D2) { ShowPage("scan"); e.Handled = true; }
            else if (ctrl && e.Key == Key.D3) { ShowPage("insights"); e.Handled = true; }
            else if (ctrl && e.Key == Key.D4) { ShowPage("activity"); e.Handled = true; }
            else if (ctrl && (e.Key == Key.D5 || e.Key == Key.OemComma)) { ShowPage("settings"); e.Handled = true; }
            else if ((ctrl && e.Key == Key.D6) || e.Key == Key.F1) { ShowPage("help"); e.Handled = true; }
            else if (e.Key == Key.Delete && !typing && page == "library") { RemoveItems(Targets()); e.Handled = true; }
        }

        // ---------- orb / tray / lifecycle ----------
        void SetupTray()
        {
            try
            {
                tray = new System.Windows.Forms.NotifyIcon { Icon = AppIcon.Icon(32), Text = "Betta File Explorer", Visible = true };
                var menu = new System.Windows.Forms.ContextMenuStrip();
                menu.Items.Add("Open Betta File Explorer", null, delegate { Win.Dispatcher.BeginInvoke(new Action(ShowDashboard)); });
                menu.Items.Add("Show floating orb", null, delegate { Win.Dispatcher.BeginInvoke(new Action(ShowOrb)); });
                menu.Items.Add("Open vault folder", null, delegate { Win.Dispatcher.BeginInvoke(new Action(OpenVault)); });
                menu.Items.Add("-");
                menu.Items.Add("Quit", null, delegate { Win.Dispatcher.BeginInvoke(new Action(Quit)); });
                tray.ContextMenuStrip = menu;
                tray.MouseClick += delegate(object o, System.Windows.Forms.MouseEventArgs e) { if (e.Button == System.Windows.Forms.MouseButtons.Left) Win.Dispatcher.BeginInvoke(new Action(ShowDashboard)); };
            }
            catch { }
        }

        public void ShowOrb()
        {
            if (orb == null)
            {
                orb = new FloatOrb(this);
                string acc; Look.Accents.TryGetValue(Cfg.accent ?? "blue", out acc); orb.SetAccent(acc ?? "#0A84FF");
                var wa = SystemParameters.WorkArea;
                double x = Cfg.float_x >= 0 ? Cfg.float_x : wa.Right - 140;
                double y = Cfg.float_y >= 0 ? Cfg.float_y : wa.Bottom - 180;
                orb.Left = Math.Max(wa.Left, Math.Min(x, wa.Right - 96)); orb.Top = Math.Max(wa.Top, Math.Min(y, wa.Bottom - 96));
                orb.SetBadge(items.Count(i => i.State == VaultState.Both || i.State == VaultState.OnDisk));
            }
            orb.Show();
            Win.Hide();
        }

        public void SaveOrbPosition(int x, int y) { Cfg.float_x = x; Cfg.float_y = y; SaveCfg(); }

        public void ShowDashboard()
        {
            Win.Show();
            if (Win.WindowState == WindowState.Minimized) Win.WindowState = WindowState.Normal;
            Win.Activate();
            if (orb != null) orb.Hide();
            Refresh();
        }

        void OnClosing(object s, CancelEventArgs e)
        {
            if (quitting || shotMode) return;
            // when the orb is showing, closing the dashboard keeps the app alive in the tray
            if (busy)
            {
                e.Cancel = true;
                ShowDialog("A job is still running", "Closing now would interrupt the transfer. Cancel the job first, or let it finish.", "OK", null, null);
                return;
            }
            Quit();
        }

        bool quitting;
        public void Quit()
        {
            if (busy) { Toast("A job is still running — cancel it first."); return; }
            quitting = true;
            if (tray != null) { tray.Visible = false; tray.Dispose(); }
            if (orb != null) orb.Close();
            if (Watcher != null) { try { Watcher.Dispose(); } catch { } Watcher = null; }
            SaveCfg();
            Application.Current.Shutdown();
        }

        public void StartHidden()
        {
            if (Cfg.start_as_float) { Win.Show(); ShowOrb(); }
            else Win.Show();
        }

        // used by --shot to drive the UI deterministically
        public FrameworkElement Root { get { return root; } }
        public ListBox LibraryList { get { return F<ListBox>("FileList"); } }
        public void SetPageForShot(string p) { ShowPage(p); }
        public void SeedScanForShot(IEnumerable<FileItem> list) { foreach (var i in list) scanItems.Add(i); UpdateScanSummary(); }
        public FileItem NewItemForShot(string path, long size, DateTime d, VaultState st) { return MakeItem(path, path, size, d, st); }
        public void ForceTheme(string t) { Cfg.theme = t; ApplyTheme(); }
        public void ForceAccent(string a) { Cfg.accent = a; ApplyTheme(); }
        public void DialogForShot() { ShowDialog("Stop tracking 2 files?", "The files themselves are not deleted — they just won't show up in your library any more.", "Remove", "Cancel", null); }
        public void ProgressForShot()
        {
            F<Border>("ProgressPill").Visibility = Visibility.Visible;
            F<TextBlock>("OpTitle").Text = "Moving to your cloud vault"; F<TextBlock>("OpPct").Text = "64%"; F<ProgressBar>("OpBar").Value = 64;
            F<TextBlock>("OpDetail").Text = "File 3 of 5  ·  Interview_take2.mp4  ·  42.1 MB/s  ·  about 12 s left";
        }
        public IList<FileItem> ScanItemsForShot() { return scanItems; }
        public void HideOverlaysForShot() { HideDialog(); HidePalette(); F<Border>("ProgressPill").Visibility = Visibility.Collapsed; }
    }
}
