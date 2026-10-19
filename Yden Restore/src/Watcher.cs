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

            // 1. Safety Shield: NEVER touch apps, installers, setup files, drivers, scripts, or lock files
            if (SmartRouter.IsSafetyShielded(path)) return;

            string fn = Path.GetFileName(path).ToLowerInvariant();
            if (fn.StartsWith("unconfirmed") || fn.Contains(".crdownload") || fn.EndsWith(".tmp") || fn.EndsWith(".part") || fn.EndsWith(".download")) return;

            string ext = Path.GetExtension(path);
            string project = shell.Cfg != null ? shell.Cfg.active_project : null;
            var comp = SmartRouter.FindCompany(path, project);
            var rule = SmartRouter.FindRule(path);

            // 2. Strict media guard: NEVER hijack general non-media files (e.g. coursework, docs, invoices)
            // even if active_project is set! Only auto-route if:
            // a) The file name has an explicit company keyword match (e.g. "bucket truck", "drelorde"), OR
            // b) It matches a custom rule, OR
            // c) An active project is set AND the file is genuinely a video, audio, or video editing project file.
            bool isMedia = SmartRouter.IsVideo(ext) || SmartRouter.IsAudio(ext) || SmartRouter.IsProject(ext);
            if (comp == null && rule == null)
            {
                if (string.IsNullOrEmpty(project) || !isMedia) return;
            }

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

                string destMode = shell.Cfg != null ? (shell.Cfg.route_destination_mode ?? "both") : "both";
                string localTarget = shell.Cfg != null ? shell.Cfg.local_route_target : null;
                string apiKey = (shell.Cfg != null && shell.Cfg.enable_ai_routing) ? shell.Cfg.gemini_api_key : null;
                bool keepLocal = shell.Cfg != null && shell.Cfg.keep_local_on_route;

                if (destMode == "local")
                {
                    var lr = SmartRouter.RouteLocal(finalPath, localTarget, project, apiKey, move: !keepLocal);
                    if (lr.Ok)
                    {
                        string targetLabel = !string.IsNullOrEmpty(lr.ClientId) ? lr.ClientId : (!string.IsNullOrEmpty(project) ? project : "Clients");
                        shell.LogActivity("route", "Auto-routed local [" + targetLabel + "] " + Path.GetFileName(lr.DestinationPath), fi.Length);
                        if (shell.Win != null && shell.Win.Dispatcher != null)
                        {
                            shell.Win.Dispatcher.BeginInvoke(new Action(delegate
                            {
                                shell.Refresh();
                                shell.Toast("⚡ Local (" + targetLabel + "): " + Path.GetFileName(lr.DestinationPath));
                            }));
                        }
                    }
                }
                else if (destMode == "both")
                {
                    // 1. Organize into local client directory
                    var lr = SmartRouter.RouteLocal(finalPath, localTarget, project, apiKey, move: true);
                    string targetFile = lr.Ok ? lr.DestinationPath : finalPath;
                    string sub = SmartRouter.ResolveSubfolder(targetFile, project);
                    var ctx = new OpContext { Token = CancellationToken.None };

                    // 2. Backup to cloud vault while keeping local copy for editing
                    var r = shell.Engine.Stash(new[] { targetFile }, ctx, sub, keepLocal: true);
                    string targetLabel = (lr.Ok && !string.IsNullOrEmpty(lr.ClientId)) ? lr.ClientId : (!string.IsNullOrEmpty(project) ? project : "Vault");
                    shell.LogActivity("route", "Auto-routed (Local + Cloud) [" + targetLabel + "] " + Path.GetFileName(targetFile), fi.Length);

                    if (shell.Win != null && shell.Win.Dispatcher != null)
                    {
                        shell.Win.Dispatcher.BeginInvoke(new Action(delegate
                        {
                            shell.Refresh();
                            shell.Toast("⚡ Local + Cloud (" + targetLabel + "): " + Path.GetFileName(targetFile));
                        }));
                    }
                }
                else // "cloud"
                {
                    string sub = SmartRouter.ResolveSubfolder(finalPath, project);
                    var ctx = new OpContext { Token = CancellationToken.None };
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
            }
            catch (Exception ex)
            {
                try { File.AppendAllText(Path.Combine(Paths.DataDir, "error.log"), DateTime.Now + " [AutoRouteWatcher] " + ex + "\r\n"); } catch { }
            }
        }

        static bool WaitForUnlock(string path, int timeoutMs)
        {
            DateTime start = DateTime.Now;
            long lastSize = -1;
            int stableChecks = 0;
            while ((DateTime.Now - start).TotalMilliseconds < timeoutMs)
            {
                try
                {
                    if (!File.Exists(path)) return false;
                    var fi = new FileInfo(path);
                    long currentSize = fi.Length;

                    // If file has content and its size is unchanged over multiple checks, browser is done
                    if (currentSize > 0 && currentSize == lastSize)
                    {
                        stableChecks++;
                        if (stableChecks >= 2)
                        {
                            // Test non-exclusive read access to confirm file handle is closed
                            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                            {
                                if (fs.Length > 0)
                                {
                                    // Give browser / OS 300ms grace period to complete any final rename / virus check
                                    Thread.Sleep(300);
                                    return true;
                                }
                            }
                        }
                    }
                    else
                    {
                        stableChecks = 0;
                        lastSize = currentSize;
                    }
                }
                catch { stableChecks = 0; }
                Thread.Sleep(800);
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
