using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;

namespace YdenRestore
{
    public static class AppIcon
    {
        static GraphicsPath RoundRect(RectangleF r, float rad)
        {
            var p = new GraphicsPath();
            float d = rad * 2;
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        public static Bitmap Draw(int s)
        {
            var bmp = new Bitmap(s, s, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                var rect = new RectangleF(s * 0.04f, s * 0.04f, s * 0.92f, s * 0.92f);
                using (var path = RoundRect(rect, s * 0.23f))
                using (var br = new LinearGradientBrush(rect, Color.FromArgb(100, 210, 255), Color.FromArgb(191, 90, 242), 50f))
                {
                    var cb = new ColorBlend(3);
                    cb.Colors = new[] { Color.FromArgb(100, 210, 255), Color.FromArgb(10, 132, 255), Color.FromArgb(191, 90, 242) };
                    cb.Positions = new[] { 0f, .55f, 1f };
                    br.InterpolationColors = cb;
                    g.FillPath(br, path);
                    using (var hl = new LinearGradientBrush(rect, Color.FromArgb(70, 255, 255, 255), Color.FromArgb(0, 255, 255, 255), 90f))
                        g.FillPath(hl, path);
                }
                using (var wb = new SolidBrush(Color.White))
                {
                    g.FillEllipse(wb, s * 0.18f, s * 0.45f, s * 0.26f, s * 0.26f);
                    g.FillEllipse(wb, s * 0.29f, s * 0.28f, s * 0.38f, s * 0.38f);
                    g.FillEllipse(wb, s * 0.54f, s * 0.43f, s * 0.28f, s * 0.28f);
                    g.FillRectangle(wb, s * 0.31f, s * 0.52f, s * 0.38f, s * 0.19f);
                }
                using (var ab = new SolidBrush(Color.FromArgb(10, 132, 255)))
                {
                    g.FillPolygon(ab, new[] { new PointF(s * .5f, s * .35f), new PointF(s * .40f, s * .48f), new PointF(s * .60f, s * .48f) });
                    g.FillRectangle(ab, s * .465f, s * .47f, s * .07f, s * .18f);
                }
            }
            return bmp;
        }

        static byte[] Png(int s)
        {
            using (var bmp = Draw(s))
            using (var ms = new MemoryStream())
            {
                bmp.Save(ms, ImageFormat.Png);
                return ms.ToArray();
            }
        }

        public static System.Drawing.Icon Icon(int s)
        {
            using (var bmp = Draw(s))
            {
                IntPtr h = bmp.GetHicon();
                return (System.Drawing.Icon)System.Drawing.Icon.FromHandle(h).Clone();
            }
        }

        public static System.Windows.Media.Imaging.BitmapFrame Frame()
        {
            var ms = new MemoryStream(Png(128));
            return System.Windows.Media.Imaging.BitmapFrame.Create(ms, System.Windows.Media.Imaging.BitmapCreateOptions.None, System.Windows.Media.Imaging.BitmapCacheOption.OnLoad);
        }

        public static void WriteIco(string path)
        {
            int[] sizes = { 16, 24, 32, 48, 64, 128, 256 };
            var pngs = sizes.Select(Png).ToList();
            using (var fs = new FileStream(path, FileMode.Create))
            using (var w = new BinaryWriter(fs))
            {
                w.Write((short)0); w.Write((short)1); w.Write((short)sizes.Length);
                int offset = 6 + 16 * sizes.Length;
                for (int i = 0; i < sizes.Length; i++)
                {
                    w.Write((byte)(sizes[i] == 256 ? 0 : sizes[i])); w.Write((byte)(sizes[i] == 256 ? 0 : sizes[i]));
                    w.Write((byte)0); w.Write((byte)0); w.Write((short)1); w.Write((short)32);
                    w.Write(pngs[i].Length); w.Write(offset);
                    offset += pngs[i].Length;
                }
                foreach (var p in pngs) w.Write(p);
            }
        }
    }

    public static class SelfTest
    {
        static StringBuilder sb = new StringBuilder();
        static int fails;
        static void Check(bool ok, string what) { sb.AppendLine((ok ? "PASS  " : "FAIL  ") + what); if (!ok) fails++; }

        static string Hash(string f) { using (var s = File.OpenRead(f)) return BitConverter.ToString(MD5.Create().ComputeHash(s)); }

        static void Rand(string path, int bytes)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            var b = new byte[bytes]; new Random(bytes).NextBytes(b); File.WriteAllBytes(path, b);
        }

        public static int Run(string logFile)
        {
            string root = Path.Combine(Path.GetTempPath(), "yden-selftest-" + Guid.NewGuid().ToString("N").Substring(0, 8));
            try
            {
                string media = Path.Combine(root, "media"), other = Path.Combine(root, "other"), vault = Path.Combine(root, "vault");
                string a = Path.Combine(media, "a.mp4"), b = Path.Combine(media, @"sub\b.wav"), c = Path.Combine(media, @"sub\c.png"), a2 = Path.Combine(other, "a.mp4");
                Rand(a, 3 * 1024 * 1024 + 17); Rand(b, 1024 * 1024); Rand(c, 5000); Rand(a2, 2 * 1024 * 1024);
                string ha = Hash(a), hb = Hash(b), hc = Hash(c), ha2 = Hash(a2);

                var eng = new VaultEngine(); eng.SetVault(vault);
                var ctx = new OpContext { Token = CancellationToken.None };
                var r = eng.Stash(new[] { media, a2 }, ctx);
                Check(r.Ok == 4 && r.Failed == 0, "stash 4 files (3 in folder + 1 duplicate name): ok=" + r.Ok + " failed=" + r.Failed);
                Check(!File.Exists(a) && !File.Exists(b) && !File.Exists(c) && !File.Exists(a2), "originals removed after verified copy");
                Check(File.Exists(Path.Combine(vault, "a.mp4")) && File.Exists(Path.Combine(vault, "a (2).mp4")), "name collision gets a unique vault name");
                Check(ctx.DoneBytes == ctx.TotalBytes && ctx.TotalBytes > 6000000, "progress counters add up (" + ctx.DoneBytes + "/" + ctx.TotalBytes + ")");

                var eng2 = new VaultEngine(); eng2.SetVault(vault);
                var snap = eng2.Snapshot();
                Check(snap.Count == 4 && snap.All(x => x.State == VaultState.InVault), "manifest survives reload; all InVault");

                var keys = snap.Select(x => x.Key).ToList();
                r = eng2.Restore(keys, false, new OpContext { Token = CancellationToken.None });
                Check(r.Ok == 4 && r.Failed == 0, "restore keeps cloud copy: ok=" + r.Ok);
                Check(Hash(a) == ha && Hash(b) == hb && Hash(c) == hc && Hash(a2) == ha2, "restored files are byte-identical");
                Check(eng2.Snapshot().All(x => x.State == VaultState.Both), "states are Both after restore");

                r = eng2.ReStash(keys, new OpContext { Token = CancellationToken.None });
                Check(r.Ok == 4 && !File.Exists(a) && !File.Exists(a2), "re-stash frees local copies again");
                Check(eng2.Snapshot().All(x => x.State == VaultState.InVault), "states back to InVault");

                r = eng2.Restore(keys, true, new OpContext { Token = CancellationToken.None });
                Check(r.Ok == 4 && File.Exists(a) && eng2.Snapshot().Count == 0 && !File.Exists(Path.Combine(vault, "a.mp4")), "restore + remove-from-vault leaves nothing behind");

                // edited local file gets re-uploaded on re-stash
                r = eng2.Stash(new[] { a }, new OpContext { Token = CancellationToken.None });
                Rand(a, 777);  // a different file now sits at the original path
                var k = eng2.Snapshot().First().Key;
                r = eng2.Restore(new[] { k }, false, new OpContext { Token = CancellationToken.None });
                Check(r.Failed == 1 && File.Exists(a), "restore refuses to clobber a different file at the original path");

                // cancellation leaves the original untouched
                string d = Path.Combine(media, "d.mp4"); Rand(d, 4 * 1024 * 1024);
                var cts = new CancellationTokenSource(); cts.Cancel();
                r = eng2.Stash(new[] { d }, new OpContext { Token = cts.Token });
                Check(r.Cancelled && File.Exists(d) && !Directory.GetFiles(vault, "*.yden-part").Any(), "cancel keeps the original and leaves no partial files");

                // compatibility with the manifest written by the old Yuhden Restorer
                string old = Path.Combine(root, "oldvault"); Directory.CreateDirectory(old);
                File.WriteAllText(Path.Combine(old, "locations.json"),
                    "{\"vault_created_at\":\"2025-01-01 10:00:00\",\"vault_updated_at\":\"2025-01-02 10:00:00\",\"description\":\"Yuhden Restorer Manifest - Original Media Paths\",\"files\":{\"clip.mp4\":{\"original_path\":\"C:\\\\Users\\\\x\\\\Videos\\\\clip.mp4\",\"size_bytes\":123456789,\"stashed_at\":\"2025-01-01 10:00:00\",\"status\":\"Stashed\"}}}");
                File.WriteAllBytes(Path.Combine(old, "clip.mp4"), new byte[10]);
                var eng3 = new VaultEngine(); eng3.SetVault(old);
                var s3 = eng3.Snapshot();
                Check(s3.Count == 1 && s3[0].Key == "clip.mp4" && s3[0].Size == 123456789 && s3[0].State == VaultState.InVault, "reads manifests created by the original Yuhden Restorer");

                var scan = VaultEngine.Scan(new[] { media }, 1000000, vault, CancellationToken.None);
                Check(scan.Count >= 2, "smart scan finds big media (" + scan.Count + ")");
            }
            catch (Exception ex) { sb.AppendLine("EXCEPTION " + ex); fails++; }
            finally { try { Directory.Delete(root, true); } catch { } }
            sb.AppendLine(fails == 0 ? "ALL TESTS PASSED" : fails + " FAILED");
            File.WriteAllText(logFile, sb.ToString());
            return fails == 0 ? 0 : 1;
        }
    }

    public static class Program
    {
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool AttachConsole(int dwProcessId);

        [STAThread]
        public static int Main(string[] args)
        {
            if (args.Length >= 2 && args[0] == "--make-icon") { AppIcon.WriteIco(args[1]); return 0; }
            if (args.Length >= 2 && args[0] == "--selftest") return SelfTest.Run(args[1]);

            if (args.Length > 0 && args[0] != "--shot" && (args[0].StartsWith("--") || args[0].StartsWith("-") || args[0] == "status" || args[0] == "list" || args[0] == "stash" || args[0] == "restore" || args[0] == "route" || args[0] == "rules" || args[0] == "add-rule" || args[0] == "browse" || args[0] == "search" || args[0] == "open" || args[0] == "clean" || args[0] == "help" || args[0] == "set-project" || args[0] == "get-project" || args[0] == "clear-project" || args[0] == "auto-route-on" || args[0] == "auto-route-off" || args[0] == "instructions"))
            {
                AttachConsole(-1);
                return AgentApi.Execute(args);
            }

            bool shot = args.Length >= 2 && args[0] == "--shot";
            Mutex mtx = null;
            EventWaitHandle showEvent = null;
            if (!shot)
            {
                bool created;
                mtx = new Mutex(true, "Betta.FileExplorer.SingleInstance", out created);
                if (!created)
                {
                    try { EventWaitHandle.OpenExisting("Betta.FileExplorer.Show").Set(); } catch { }
                    return 0;
                }
                showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, "Betta.FileExplorer.Show");
            }
            else ShotRunner.Prepare(args[1]);

            Shell.SetAppId();
            var app = new System.Windows.Application { ShutdownMode = System.Windows.ShutdownMode.OnExplicitShutdown };
            var shell = new Shell(shot);
            if (shot) ShotRunner.Run(app, shell, args[1]);
            else
            {
                shell.StartHidden();
                var paths = args.Where(a => File.Exists(a) || Directory.Exists(a)).ToList();
                if (paths.Count > 0) shell.Win.Dispatcher.BeginInvoke(new Action(delegate { shell.AddPaths(paths); }));
                var t = new Thread(delegate()
                {
                    while (true)
                    {
                        showEvent.WaitOne();
                        try { shell.Win.Dispatcher.BeginInvoke(new Action(shell.ShowDashboard)); } catch { return; }
                    }
                });
                t.IsBackground = true; t.Start();
            }
            app.DispatcherUnhandledException += delegate(object o, System.Windows.Threading.DispatcherUnhandledExceptionEventArgs e)
            {
                try { File.AppendAllText(Path.Combine(Paths.DataDir, "error.log"), DateTime.Now + "  " + e.Exception + "\r\n\r\n"); } catch { }
                e.Handled = true;
            };
            app.Run();
            GC.KeepAlive(mtx);
            return 0;
        }
    }
}
