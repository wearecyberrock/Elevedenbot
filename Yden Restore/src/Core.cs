using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Web.Script.Serialization;

namespace YdenRestore
{
    public enum VaultState { InVault, OnDisk, Both, Missing }

    // ---- persisted data (manifest keeps the same shape as the original "Yuhden Restorer") ----
    public class ManifestFileEntry
    {
        public string original_path { get; set; }
        public long size_bytes { get; set; }
        public string stashed_at { get; set; }
        public string status { get; set; }
    }

    public class ManifestData
    {
        public string vault_created_at { get; set; }
        public string vault_updated_at { get; set; }
        public string description { get; set; }
        public Dictionary<string, ManifestFileEntry> files { get; set; }
        public ManifestData()
        {
            files = new Dictionary<string, ManifestFileEntry>(StringComparer.OrdinalIgnoreCase);
            description = "Betta File Explorer Manifest - Original Media Paths";
            vault_created_at = Util.Now();
            vault_updated_at = vault_created_at;
        }
    }

    public class AppSettings
    {
        public string custom_vault_path { get; set; }
        public int float_x { get; set; }
        public int float_y { get; set; }
        public bool start_as_float { get; set; }
        public string theme { get; set; }          // system | light | dark
        public string accent { get; set; }         // blue | purple | pink | orange | green | graphite
        public string glass { get; set; }          // acrylic | mica | off
        public bool keep_cloud_copy { get; set; }
        public bool confirm_remove { get; set; }
        public int min_scan_mb { get; set; }
        public long lifetime_freed { get; set; }
        public bool auto_route_downloads { get; set; }
        public bool keep_local_on_route { get; set; }
        public string active_project { get; set; }
        public List<string> recent_projects { get; set; }
        public List<string> scan_folders { get; set; }
        public string gemini_api_key { get; set; }
        public bool enable_ai_routing { get; set; }
        public string local_route_target { get; set; }
        public string route_destination_mode { get; set; } // "local" | "cloud" | "both"
        public AppSettings()
        {
            float_x = -1; float_y = -1;
            theme = "system"; accent = "blue"; glass = "acrylic";
            keep_cloud_copy = true; confirm_remove = true; min_scan_mb = 50;
            auto_route_downloads = true;
            keep_local_on_route = true;
            active_project = "LNR";
            recent_projects = new List<string> { "LNR", "DRL", "RKB", "BND", "EVS", "JLT", "EED" };
            scan_folders = new List<string>();
            route_destination_mode = "both";
        }
    }

    public class ActivityEntry
    {
        public string time { get; set; }
        public string kind { get; set; }
        public string text { get; set; }
        public long bytes { get; set; }
    }

    public class ActivityData
    {
        public List<ActivityEntry> items { get; set; }
        public ActivityData() { items = new List<ActivityEntry>(); }
    }

    public class SnapRow
    {
        public string Key;
        public string OriginalPath;
        public long Size;
        public string StashedAt;
        public VaultState State;
    }

    public class ScanHit
    {
        public string Path;
        public long Size;
        public DateTime Modified;
    }

    public class OpContext
    {
        public CancellationToken Token;
        public volatile string Phase = "";
        public volatile string Current = "";
        public long TotalBytes;
        public long DoneBytes;
        public int Count;
        public int Index;
        public DateTime Started = DateTime.UtcNow;
    }

    public class OpResult
    {
        public int Ok, Failed, Skipped;
        public long Bytes;
        public bool Cancelled;
        public List<string> Errors = new List<string>();
        public List<string> Keys = new List<string>();
    }

    public static class Util
    {
        public static string Now() { return DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"); }

        public static string FormatSize(long b)
        {
            if (b >= 1073741824L) return (b / 1073741824.0).ToString("0.00") + " GB";
            if (b >= 1048576L) return (b / 1048576.0).ToString("0.0") + " MB";
            if (b >= 1024L) return (b / 1024.0).ToString("0") + " KB";
            return b + " B";
        }

        public static string Ago(DateTime t)
        {
            TimeSpan s = DateTime.Now - t;
            if (s.TotalSeconds < 45) return "just now";
            if (s.TotalMinutes < 60) return ((int)s.TotalMinutes) + " min ago";
            if (s.TotalHours < 24) return ((int)s.TotalHours) + " h ago";
            if (s.TotalDays < 2) return "yesterday";
            if (s.TotalDays < 30) return ((int)s.TotalDays) + " days ago";
            return t.ToString("MMM d, yyyy");
        }

        public static DateTime ParseDate(string s)
        {
            DateTime d;
            if (DateTime.TryParse(s, out d)) return d;
            return DateTime.MinValue;
        }

        public static readonly HashSet<string> Video = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".wmv", ".flv", ".mpg", ".mpeg", ".mts", ".3gp" };
        public static readonly HashSet<string> Audio = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".wma", ".aiff" };
        public static readonly HashSet<string> Image = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp", ".heic", ".tif", ".tiff", ".psd" };
        public static readonly HashSet<string> Project = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".ccp", ".prproj", ".drp", ".aep", ".fcpbundle", ".veg", ".kdenlive" };
        public static readonly HashSet<string> Archive = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".zip", ".rar", ".7z", ".tar", ".gz", ".iso" };

        public static string KindOf(string ext)
        {
            if (Video.Contains(ext)) return "Video";
            if (Audio.Contains(ext)) return "Audio";
            if (Image.Contains(ext)) return "Image";
            if (Project.Contains(ext)) return "Project";
            if (Archive.Contains(ext)) return "Archive";
            return "Other";
        }

        public static bool IsMedia(string ext)
        {
            return Video.Contains(ext) || Audio.Contains(ext) || Image.Contains(ext) || Project.Contains(ext);
        }
    }

    public static class Paths
    {
        public static string DataDir
        {
            get
            {
                string e = Environment.GetEnvironmentVariable("BETTA_DATA") ?? Environment.GetEnvironmentVariable("YDEN_DATA");
                if (!string.IsNullOrEmpty(e)) return e;
                string bDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BettaFileExplorer");
                string yDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "YdenRestore");
                if (!Directory.Exists(bDir) && Directory.Exists(yDir)) return yDir;
                return bDir;
            }
        }
        public static string SettingsFile { get { return Path.Combine(DataDir, "settings.json"); } }
        public static string ActivityFile { get { return Path.Combine(DataDir, "activity.json"); } }
        public static string DefaultVault
        {
            get
            {
                string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                string[] candidates = new string[]
                {
                    Path.Combine(home, @"GoogleDrive_Upload_Ready\Videos\CapCut Media Vault"),
                    Path.Combine(home, @"Google Drive Streaming\My Drive\CapCut Media Vault"),
                    Path.Combine(home, @"Google Drive\CapCut Media Vault")
                };
                foreach (string c in candidates)
                {
                    string parent = Path.GetDirectoryName(c);
                    if (Directory.Exists(parent)) return c;
                }
                return Path.Combine(home, @"Videos\CapCut Media Vault");
            }
        }
        public static string DefaultLocalDestination
        {
            get
            {
                string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                return Path.Combine(home, @"Videos\Clients");
            }
        }
    }

    public static class Store
    {
        static readonly JavaScriptSerializer Ser = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

        public static T Load<T>(string file) where T : class, new()
        {
            try
            {
                if (File.Exists(file))
                {
                    T t = Ser.Deserialize<T>(File.ReadAllText(file));
                    if (t != null) return t;
                }
            }
            catch { }
            return new T();
        }

        public static void Save(string file, object data)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                string tmp = file + ".tmp";
                File.WriteAllText(tmp, Ser.Serialize(data));
                if (File.Exists(file)) File.Delete(file);
                File.Move(tmp, file);
            }
            catch { }
        }
    }

    public class ActivityLog
    {
        public ActivityData Data;
        public ActivityLog() { Data = Store.Load<ActivityData>(Paths.ActivityFile); if (Data.items == null) Data.items = new List<ActivityEntry>(); }

        public void Add(string kind, string text, long bytes)
        {
            lock (Data)
            {
                Data.items.Insert(0, new ActivityEntry { time = Util.Now(), kind = kind, text = text, bytes = bytes });
                if (Data.items.Count > 300) Data.items.RemoveRange(300, Data.items.Count - 300);
                Store.Save(Paths.ActivityFile, Data);
            }
        }

        public void Clear() { lock (Data) { Data.items.Clear(); Store.Save(Paths.ActivityFile, Data); } }
    }

    // ---- the engine: stash / restore / re-stash with verified copies ----
    public class VaultEngine
    {
        public string VaultPath;
        public ManifestData Manifest = new ManifestData();
        readonly object sync = new object();
        readonly JavaScriptSerializer ser = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

        public string ManifestFile { get { return Path.Combine(VaultPath, "locations.json"); } }

        public void SetVault(string path)
        {
            Directory.CreateDirectory(path);
            VaultPath = path;
            Load();
        }

        public void Load()
        {
            lock (sync)
            {
                ManifestData m = null;
                try
                {
                    if (File.Exists(ManifestFile)) m = ser.Deserialize<ManifestData>(File.ReadAllText(ManifestFile));
                }
                catch
                {
                    try { File.Copy(ManifestFile, ManifestFile + ".corrupt-" + DateTime.Now.ToString("yyyyMMddHHmmss"), true); } catch { }
                }
                if (m == null) m = new ManifestData();
                var d = new Dictionary<string, ManifestFileEntry>(StringComparer.OrdinalIgnoreCase);
                if (m.files != null) foreach (var kv in m.files) if (kv.Value != null && kv.Value.original_path != null) d[kv.Key] = kv.Value;
                m.files = d;
                Manifest = m;
            }
        }

        public void Save()
        {
            lock (sync)
            {
                Manifest.vault_updated_at = Util.Now();
                string tmp = ManifestFile + ".tmp";
                File.WriteAllText(tmp, ser.Serialize(Manifest));
                if (File.Exists(ManifestFile)) File.Delete(ManifestFile);
                File.Move(tmp, ManifestFile);
            }
        }

        public List<SnapRow> Snapshot()
        {
            List<KeyValuePair<string, ManifestFileEntry>> all;
            lock (sync) { all = Manifest.files.ToList(); }
            var rows = new List<SnapRow>(all.Count);
            foreach (var kv in all)
            {
                bool inVault = File.Exists(Path.Combine(VaultPath, kv.Key));
                bool onDisk = File.Exists(kv.Value.original_path);
                VaultState st = inVault ? (onDisk ? VaultState.Both : VaultState.InVault) : (onDisk ? VaultState.OnDisk : VaultState.Missing);
                rows.Add(new SnapRow { Key = kv.Key, OriginalPath = kv.Value.original_path, Size = kv.Value.size_bytes, StashedAt = kv.Value.stashed_at, State = st });
            }
            return rows;
        }

        public void RemoveEntries(IEnumerable<string> keys)
        {
            lock (sync) { foreach (string k in keys) Manifest.files.Remove(k); }
            Save();
        }

        string UniqueKey(string name)
        {
            string dir = Path.GetDirectoryName(name);
            string stem = Path.GetFileNameWithoutExtension(name), ext = Path.GetExtension(name);
            string cand = name;
            int n = 2;
            while (true)
            {
                bool taken;
                lock (sync) { taken = Manifest.files.ContainsKey(cand); }
                if (!taken && !File.Exists(Path.Combine(VaultPath, cand))) return cand;
                string fileWithN = stem + " (" + n + ")" + ext;
                cand = string.IsNullOrEmpty(dir) ? fileWithN : Path.Combine(dir, fileWithN);
                n++;
            }
        }

        static List<string> Expand(IEnumerable<string> inputs, OpContext ctx)
        {
            var list = new List<string>();
            foreach (string p in inputs)
            {
                ctx.Token.ThrowIfCancellationRequested();
                try
                {
                    if (Directory.Exists(p)) EnumerateSafe(p, list, ctx);
                    else if (File.Exists(p)) list.Add(p);
                }
                catch (OperationCanceledException) { throw; }
                catch { }
            }
            return list;
        }

        static void EnumerateSafe(string dir, List<string> into, OpContext ctx)
        {
            ctx.Token.ThrowIfCancellationRequested();
            try { foreach (string f in Directory.GetFiles(dir)) into.Add(f); } catch { }
            try { foreach (string d in Directory.GetDirectories(dir)) EnumerateSafe(d, into, ctx); } catch (OperationCanceledException) { throw; } catch { }
        }

        static void ClearReadOnly(string p)
        {
            FileAttributes a = File.GetAttributes(p);
            if ((a & FileAttributes.ReadOnly) != 0) File.SetAttributes(p, a & ~FileAttributes.ReadOnly);
        }

        static void DeleteLocal(string p)
        {
            ClearReadOnly(p);
            for (int i = 0; ; i++)
            {
                try { File.Delete(p); return; }
                catch (IOException) { if (i >= 2) throw; Thread.Sleep(250); }
            }
        }

        // copies via a temp file, verifies length, then swaps into place
        static void CopyVerified(string src, string dst, OpContext ctx)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(dst));
            string tmp = dst + ".yden-part";
            try
            {
                long expected = new FileInfo(src).Length;
                using (var inp = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 1 << 20, FileOptions.SequentialScan))
                using (var outp = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20))
                {
                    byte[] buf = new byte[1 << 20];
                    int n;
                    while ((n = inp.Read(buf, 0, buf.Length)) > 0)
                    {
                        ctx.Token.ThrowIfCancellationRequested();
                        outp.Write(buf, 0, n);
                        Interlocked.Add(ref ctx.DoneBytes, n);
                    }
                    outp.Flush(true);
                    if (outp.Length != expected) throw new IOException("Size check failed after copy.");
                }
                try { File.SetLastWriteTimeUtc(tmp, File.GetLastWriteTimeUtc(src)); } catch { }
                if (File.Exists(dst)) { ClearReadOnly(dst); File.Delete(dst); }
                File.Move(tmp, dst);
            }
            catch
            {
                try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
                throw;
            }
        }

        public OpResult Stash(IEnumerable<string> inputs, OpContext ctx, string subfolder = null, bool keepLocal = false)
        {
            var r = new OpResult();
            try
            {
                ctx.Phase = "Scanning";
                List<string> files = Expand(inputs, ctx);
                ctx.Count = files.Count;
                long total = 0;
                foreach (string f in files) { try { total += new FileInfo(f).Length; } catch { } }
                ctx.TotalBytes = total;
                ctx.Phase = keepLocal ? "Backing up to vault" : "Moving to vault";
                string vaultFull = Path.GetFullPath(VaultPath).TrimEnd('\\') + "\\";
                int sinceSave = 0;
                foreach (string f in files)
                {
                    ctx.Token.ThrowIfCancellationRequested();
                    ctx.Current = Path.GetFileName(f);
                    ctx.Index++;
                    try
                    {
                        string full = Path.GetFullPath(f);
                        if (full.StartsWith(vaultFull, StringComparison.OrdinalIgnoreCase) || full.EndsWith(".yden-part", StringComparison.OrdinalIgnoreCase)) { r.Skipped++; continue; }
                        var fi = new FileInfo(full);
                        if (!fi.Exists) { r.Skipped++; continue; }
                        string key = null;
                        lock (sync)
                        {
                            foreach (var kv in Manifest.files)
                                if (string.Equals(kv.Value.original_path, full, StringComparison.OrdinalIgnoreCase)) { key = kv.Key; break; }
                        }
                        bool existing = key != null;
                        if (key == null)
                        {
                            string rel = !string.IsNullOrEmpty(subfolder) ? Path.Combine(subfolder, fi.Name) : fi.Name;
                            key = UniqueKey(rel);
                        }
                        string dest = Path.Combine(VaultPath, key);
                        long size = fi.Length;
                        if (existing && File.Exists(dest) && new FileInfo(dest).Length == size) Interlocked.Add(ref ctx.DoneBytes, size);
                        else CopyVerified(full, dest, ctx);
                        lock (sync)
                        {
                            Manifest.files[key] = new ManifestFileEntry { original_path = full, size_bytes = size, stashed_at = Util.Now(), status = keepLocal ? "Both" : "Stashed" };
                        }
                        if (++sinceSave >= 20) { Save(); sinceSave = 0; }
                        if (!keepLocal)
                        {
                            try { DeleteLocal(full); }
                            catch (Exception ex)
                            {
                                r.Failed++;
                                r.Errors.Add(fi.Name + ": copied to vault but the original is in use and was kept (" + ex.Message + ")");
                                r.Keys.Add(key);
                                continue;
                            }
                        }
                        r.Ok++; r.Bytes += size; r.Keys.Add(key);
                    }
                    catch (OperationCanceledException) { throw; }
                    catch (Exception ex) { r.Failed++; r.Errors.Add(Path.GetFileName(f) + ": " + ex.Message); }
                }
            }
            catch (OperationCanceledException) { r.Cancelled = true; }
            try { Save(); } catch (Exception ex) { r.Errors.Add("Could not save locations.json: " + ex.Message); }
            return r;
        }

        ManifestFileEntry Entry(string key)
        {
            lock (sync) { ManifestFileEntry e; return Manifest.files.TryGetValue(key, out e) ? e : null; }
        }

        // copies vault files back to their original paths
        public OpResult Restore(IEnumerable<string> keys, bool removeFromVault, OpContext ctx)
        {
            var r = new OpResult();
            var list = keys.ToList();
            ctx.Count = list.Count;
            ctx.Phase = "Restoring";
            foreach (string k in list)
            {
                ManifestFileEntry e = Entry(k);
                if (e == null) continue;
                try { ctx.TotalBytes += File.Exists(Path.Combine(VaultPath, k)) && !File.Exists(e.original_path) ? e.size_bytes : 0; } catch { }
            }
            try
            {
                foreach (string k in list)
                {
                    ctx.Token.ThrowIfCancellationRequested();
                    ManifestFileEntry e = Entry(k);
                    if (e == null) continue;
                    ctx.Current = k; ctx.Index++;
                    string vf = Path.Combine(VaultPath, k);
                    try
                    {
                        bool vaultHas = File.Exists(vf);
                        bool diskHas = File.Exists(e.original_path);
                        if (!vaultHas && !diskHas) { r.Failed++; r.Errors.Add(k + ": not found in the vault (Drive may still be syncing)"); continue; }
                        if (!vaultHas) { r.Skipped++; continue; }
                        if (diskHas)
                        {
                            if (new FileInfo(e.original_path).Length != new FileInfo(vf).Length)
                            { r.Failed++; r.Errors.Add(k + ": a different file already exists at the original location"); continue; }
                            r.Skipped++;
                        }
                        else
                        {
                            CopyVerified(vf, e.original_path, ctx);
                            r.Ok++; r.Bytes += e.size_bytes;
                        }
                        e.status = "Restored";
                        r.Keys.Add(k);
                        if (removeFromVault)
                        {
                            ClearReadOnly(vf); File.Delete(vf);
                            lock (sync) { Manifest.files.Remove(k); }
                        }
                    }
                    catch (OperationCanceledException) { throw; }
                    catch (Exception ex) { r.Failed++; r.Errors.Add(k + ": " + ex.Message); }
                }
            }
            catch (OperationCanceledException) { r.Cancelled = true; }
            try { Save(); } catch (Exception ex) { r.Errors.Add("Could not save locations.json: " + ex.Message); }
            return r;
        }

        // removes the local copies of files that are safely held in the vault
        public OpResult ReStash(IEnumerable<string> keys, OpContext ctx)
        {
            var r = new OpResult();
            var list = keys.ToList();
            ctx.Count = list.Count;
            ctx.Phase = "Freeing disk space";
            foreach (string k in list)
            {
                ManifestFileEntry e = Entry(k);
                if (e == null) continue;
                try
                {
                    string vf = Path.Combine(VaultPath, k);
                    if (File.Exists(e.original_path) && (!File.Exists(vf) || new FileInfo(vf).Length != new FileInfo(e.original_path).Length)) ctx.TotalBytes += new FileInfo(e.original_path).Length;
                }
                catch { }
            }
            try
            {
                foreach (string k in list)
                {
                    ctx.Token.ThrowIfCancellationRequested();
                    ManifestFileEntry e = Entry(k);
                    if (e == null) continue;
                    ctx.Current = k; ctx.Index++;
                    try
                    {
                        string vf = Path.Combine(VaultPath, k);
                        if (!File.Exists(e.original_path)) { r.Skipped++; continue; }
                        long size = new FileInfo(e.original_path).Length;
                        if (!File.Exists(vf) || new FileInfo(vf).Length != size)
                        {
                            CopyVerified(e.original_path, vf, ctx);
                            e.size_bytes = size;
                        }
                        DeleteLocal(e.original_path);
                        e.status = "Stashed";
                        r.Ok++; r.Bytes += size; r.Keys.Add(k);
                    }
                    catch (OperationCanceledException) { throw; }
                    catch (Exception ex) { r.Failed++; r.Errors.Add(k + ": " + ex.Message); }
                }
            }
            catch (OperationCanceledException) { r.Cancelled = true; }
            try { Save(); } catch (Exception ex) { r.Errors.Add("Could not save locations.json: " + ex.Message); }
            return r;
        }

        // finds big media files in the watched folders
        public static List<ScanHit> Scan(IEnumerable<string> folders, long minBytes, string vaultPath, CancellationToken token)
        {
            var hits = new List<ScanHit>();
            string vaultFull = string.IsNullOrEmpty(vaultPath) ? "\u0001" : Path.GetFullPath(vaultPath).TrimEnd('\\') + "\\";
            foreach (string f in folders) ScanDir(f, hits, minBytes, vaultFull, token, 0);
            hits.Sort((a, b) => b.Size.CompareTo(a.Size));
            return hits;
        }

        static void ScanDir(string dir, List<ScanHit> hits, long minBytes, string vaultFull, CancellationToken token, int depth)
        {
            token.ThrowIfCancellationRequested();
            if (depth > 12 || !Directory.Exists(dir)) return;
            if ((Path.GetFullPath(dir).TrimEnd('\\') + "\\").StartsWith(vaultFull, StringComparison.OrdinalIgnoreCase)) return;
            try
            {
                foreach (string f in Directory.GetFiles(dir))
                {
                    try
                    {
                        if (!Util.IsMedia(Path.GetExtension(f))) continue;
                        var fi = new FileInfo(f);
                        if (fi.Length >= minBytes) hits.Add(new ScanHit { Path = f, Size = fi.Length, Modified = fi.LastWriteTime });
                    }
                    catch { }
                }
            }
            catch { }
            try { foreach (string d in Directory.GetDirectories(dir)) ScanDir(d, hits, minBytes, vaultFull, token, depth + 1); }
            catch (OperationCanceledException) { throw; }
            catch { }
        }
    }
}
