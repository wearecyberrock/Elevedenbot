using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;

namespace YdenRestore
{
    public class AutoRouteWatcher : IDisposable
    {
        readonly Shell shell;
        readonly List<FileSystemWatcher> watchers = new List<FileSystemWatcher>();
        readonly HashSet<string> processed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        readonly object sync = new object();
        bool isEnabled = true;

        public bool IsEnabled
        {
            get { return isEnabled; }
            set
            {
                isEnabled = value;
                foreach (var w in watchers)
                {
                    try { w.EnableRaisingEvents = value; } catch { }
                }
            }
        }

        public AutoRouteWatcher(Shell s)
        {
            shell = s;
            if (shell.Cfg != null) isEnabled = shell.Cfg.auto_route_downloads;
            Start();
        }

        public void Start()
        {
            Stop();
            string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            var dirs = new List<string>
            {
                Path.Combine(home, "Downloads"),
                Path.Combine(home, "Desktop")
            };

            foreach (var dir in dirs)
            {
                if (!Directory.Exists(dir)) continue;
                try
                {
                    var fsw = new FileSystemWatcher(dir)
                    {
                        NotifyFilter = NotifyFilters.FileName | NotifyFilters.LastWrite | NotifyFilters.Size,
                        IncludeSubdirectories = false,
                        EnableRaisingEvents = isEnabled
                    };
                    fsw.Created += delegate(object o, FileSystemEventArgs e) { OnCandidate(e.FullPath); };
                    fsw.Renamed += delegate(object o, RenamedEventArgs e) { OnCandidate(e.FullPath); };
                    watchers.Add(fsw);
                }
                catch { }
            }
        }

        public void Stop()
        {
            foreach (var w in watchers)
            {
                try { w.EnableRaisingEvents = false; w.Dispose(); } catch { }
            }
            watchers.Clear();
        }

        public void Dispose()
        {
            Stop();
        }

        void OnCandidate(string path)
        {
            if (!isEnabled || string.IsNullOrEmpty(path)) return;

            // 1. Safety Shield: NEVER touch or hijack apps, installers, setup files, drivers, scripts, or lock files
            if (SmartRouter.IsSafetyShielded(path)) return;

            string project = shell.Cfg != null ? shell.Cfg.active_project : null;
            var comp = SmartRouter.FindCompany(path, project);
            var rule = SmartRouter.FindRule(path);

            // If no company matches, no active project, and no rule, don't hijack arbitrary non-media files
            if (comp == null && string.IsNullOrEmpty(project) && rule == null) return;

            ThreadPool.QueueUserWorkItem(delegate
            {
                HandleFile(path, project);
            });
        }

        void HandleFile(string path, string project)
        {
            lock (sync)
            {
                if (processed.Contains(path)) return;
                processed.Add(path);
            }

            // Wait up to 15 seconds for file write / download lock to complete
            if (!WaitForUnlock(path, 15000)) return;

            try
            {
                var fi = new FileInfo(path);
                if (!fi.Exists || fi.Length == 0) return;

                string dir = fi.DirectoryName;
                string oldName = fi.Name;
                string newName = SmartRouter.FormatFileName(oldName, project);
                string finalPath = path;

                // Rename locally to standardized canonical name: [CLIENT_ID]_[FORMAT]_[DATE]_[NAME].[ext]
                if (!string.Equals(oldName, newName, StringComparison.OrdinalIgnoreCase))
                {
                    string target = Path.Combine(dir, newName);
                    target = GetUniqueLocalPath(target);
                    try
                    {
                        File.Move(path, target);
                        finalPath = target;
                    }
                    catch { finalPath = path; }
                }

                // Resolve target subfolder in cloud vault using the 2-Stage Hybrid Architecture
                string sub = SmartRouter.ResolveSubfolder(finalPath, project);
                var ctx = new OpContext { Token = CancellationToken.None };

                // User option: keep local copy so user can immediately access and edit it in CapCut/Premiere!
                bool keepLocal = shell.Cfg != null && shell.Cfg.keep_local_on_route;
                var r = shell.Engine.Stash(new[] { finalPath }, ctx, sub, keepLocal);
                if (r.Ok > 0)
                {
                    if (!keepLocal)
                    {
                        shell.Cfg.lifetime_freed += r.Bytes;
                        shell.SaveCfg();
                    }

                    var comp = SmartRouter.FindCompany(finalPath, project);
                    string targetLabel = comp != null ? comp.Id : (!string.IsNullOrEmpty(project) ? project : "Vault");
                    string modeDesc = keepLocal ? " (Backed up; Local copy ready for editing)" : " (Freed from disk)";
                    shell.LogActivity("route", "Auto-routed [" + targetLabel + "] " + Path.GetFileName(finalPath) + modeDesc, r.Bytes);

                    if (shell.Win != null && shell.Win.Dispatcher != null)
                    {
                        shell.Win.Dispatcher.BeginInvoke(new Action(delegate
                        {
                            shell.Refresh();
                            shell.Toast("⚡ " + targetLabel + modeDesc + ": " + Path.GetFileName(finalPath));
                        }));
                    }
                }
            }
            catch (Exception ex)
            {
                try { File.AppendAllText(Path.Combine(Paths.DataDir, "error.log"), DateTime.Now + " [AutoRouteWatcher] " + ex + "\r\n"); } catch { }
            }
        }

        static bool WaitForUnlock(string path, int timeoutMs)
        {
            DateTime start = DateTime.Now;
            while ((DateTime.Now - start).TotalMilliseconds < timeoutMs)
            {
                try
                {
                    if (!File.Exists(path)) return false;
                    using (var fs = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                    {
                        if (fs.Length > 0) return true;
                    }
                }
                catch { }
                Thread.Sleep(600);
            }
            return false;
        }

        public static string GetUniqueLocalPath(string path)
        {
            if (!File.Exists(path)) return path;
            string dir = Path.GetDirectoryName(path);
            string stem = Path.GetFileNameWithoutExtension(path);
            string ext = Path.GetExtension(path);
            int n = 2;
            while (true)
            {
                string cand = Path.Combine(dir, stem + " (" + n + ")" + ext);
                if (!File.Exists(cand)) return cand;
                n++;
            }
        }
    }
}
