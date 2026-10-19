using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Web.Script.Serialization;

namespace YdenRestore
{
    public static class AgentApi
    {
        static readonly JavaScriptSerializer Ser = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

        public static int Execute(string[] args)
        {
            if (args == null || args.Length == 0) return 0;
            string raw = args[0].Trim();
            string cmd = raw.ToLowerInvariant();
            if (cmd.StartsWith("--agent-")) cmd = cmd.Substring(8);
            else if (cmd.StartsWith("--")) cmd = cmd.Substring(2);
            else if (cmd.StartsWith("-")) cmd = cmd.Substring(1);
            else if (cmd.StartsWith("/")) cmd = cmd.Substring(1);

            try
            {
                var settings = Store.Load<AppSettings>(Paths.SettingsFile);
                string vaultPath = !string.IsNullOrEmpty(settings.custom_vault_path) && Directory.Exists(settings.custom_vault_path)
                    ? settings.custom_vault_path
                    : Paths.DefaultVault;

                var engine = new VaultEngine();
                engine.SetVault(vaultPath);

                if (cmd == "status" || cmd == "s")
                {
                    DriveInfo cDrive = null;
                    try { cDrive = new DriveInfo("C"); } catch { }

                    long cFree = cDrive != null ? cDrive.AvailableFreeSpace : 0;
                    var snap = engine.Snapshot();
                    long totalVaulted = snap.Sum(s => s.Size);

                    var res = new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "vault_path", vaultPath },
                        { "active_project", settings.active_project },
                        { "auto_route_downloads", settings.auto_route_downloads },
                        { "keep_local_on_route", settings.keep_local_on_route },
                        { "total_vaulted_files", snap.Count },
                        { "total_vaulted_bytes", totalVaulted },
                        { "total_vaulted_formatted", Util.FormatSize(totalVaulted) },
                        { "c_drive_free_bytes", cFree },
                        { "c_drive_free_gb", Math.Round(cFree / 1073741824.0, 2) },
                        { "google_drive_online", Directory.Exists(Path.GetDirectoryName(vaultPath)) },
                        { "active_routes_count", SmartRouter.LoadRules().Count }
                    };
                    Console.WriteLine(Ser.Serialize(res));
                    return 0;
                }

                if (cmd == "set-project" || cmd == "project")
                {
                    if (args.Length < 2)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Usage: set-project <id>" }));
                        return 1;
                    }
                    string projId = args[1].Trim();
                    settings.active_project = projId;
                    if (settings.recent_projects == null) settings.recent_projects = new List<string>();
                    if (!settings.recent_projects.Contains(projId, StringComparer.OrdinalIgnoreCase))
                    {
                        settings.recent_projects.Insert(0, projId);
                    }
                    Store.Save(Paths.SettingsFile, settings);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        active_project = projId,
                        message = "Active project set to: " + projId,
                        vault_folder = Path.Combine(vaultPath, projId)
                    }));
                    return 0;
                }

                if (cmd == "get-project")
                {
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        active_project = settings.active_project,
                        recent_projects = settings.recent_projects
                    }));
                    return 0;
                }

                if (cmd == "clear-project")
                {
                    settings.active_project = null;
                    Store.Save(Paths.SettingsFile, settings);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        active_project = (string)null,
                        message = "Active project cleared. Files will route by category rules."
                    }));
                    return 0;
                }

                if (cmd == "auto-route-on")
                {
                    settings.auto_route_downloads = true;
                    Store.Save(Paths.SettingsFile, settings);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        auto_route_downloads = true,
                        message = "Real-time auto-routing for downloads & desktop enabled."
                    }));
                    return 0;
                }

                if (cmd == "auto-route-off")
                {
                    settings.auto_route_downloads = false;
                    Store.Save(Paths.SettingsFile, settings);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        auto_route_downloads = false,
                        message = "Real-time auto-routing paused."
                    }));
                    return 0;
                }

                if (cmd == "keep-local-on" || cmd == "tether-on")
                {
                    settings.keep_local_on_route = true;
                    Store.Save(Paths.SettingsFile, settings);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        keep_local_on_route = true,
                        message = "Safe Tether enabled: files remain in Downloads for editing while backing up to Google Drive."
                    }));
                    return 0;
                }

                if (cmd == "keep-local-off" || cmd == "tether-off")
                {
                    settings.keep_local_on_route = false;
                    Store.Save(Paths.SettingsFile, settings);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        keep_local_on_route = false,
                        message = "Direct Move enabled: files moved directly to cloud vault to free local space immediately."
                    }));
                    return 0;
                }

                if (cmd == "set-api-key" || cmd == "set-key")
                {
                    if (args.Length < 2)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Usage: set-api-key <GEMINI_API_KEY>" }));
                        return 1;
                    }
                    string key = args[1].Trim();
                    settings.gemini_api_key = key;
                    settings.enable_ai_routing = true;
                    Store.Save(Paths.SettingsFile, settings);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        enable_ai_routing = true,
                        message = "AI API key configured. Multimodal video frame and audio probe routing enabled."
                    }));
                    return 0;
                }

                if (cmd == "get-api-key")
                {
                    bool hasKey = !string.IsNullOrEmpty(settings.gemini_api_key);
                    string masked = hasKey ? settings.gemini_api_key.Substring(0, Math.Min(6, settings.gemini_api_key.Length)) + "..." : null;
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        configured = hasKey,
                        key_masked = masked,
                        enable_ai_routing = settings.enable_ai_routing
                    }));
                    return 0;
                }

                if (cmd == "ai-test" || cmd == "test-ai")
                {
                    if (args.Length < 2)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Usage: test-ai <file-path>" }));
                        return 1;
                    }
                    string p = args[1].Trim();
                    if (!File.Exists(p))
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "File not found: " + p }));
                        return 1;
                    }
                    string key = settings.gemini_api_key ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY");
                    if (string.IsNullOrEmpty(key))
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "No Gemini API key configured. Run 'betta --set-api-key <KEY>' first." }));
                        return 1;
                    }
                    string title;
                    var comp = SmartRouter.ClassifyWithGemini(p, key, out title);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        file = Path.GetFileName(p),
                        matched_client = comp != null ? comp.Id : "NONE",
                        client_name = comp != null ? comp.Name : null,
                        suggested_title = title
                    }));
                    return 0;
                }

                if (cmd == "instructions" || cmd == "agent-instructions")
                {
                    var instructions = new Dictionary<string, object>
                    {
                        { "name", "Betta File Explorer Agent Protocol" },
                        { "version", "2.0.0" },
                        { "description", "High-performance, zero-friction file explorer and cloud vault engine designed for AI agents and human creators. Free local C: drive space, auto-clean download hashes, tether cloud files to local paths for CapCut/NLEs with zero offline media errors." },
                        { "token_efficiency", "All CLI outputs return compact JSON (<100 tokens average) to minimize agent context window usage." },
                        { "cli_tools", new[] { "betta.exe", "bfe.exe", "yden.exe" } },
                        { "commands", new Dictionary<string, string>
                            {
                                { "status", "Get vault path, active project, auto-route state, vaulted counts, and C: drive free space" },
                                { "set-project <id>", "Set active project tag (DRL, LNR, RKB, BND, EVS, JLT, EED, or custom). Standardizes names and routes to dedicated company folders" },
                                { "get-project", "Get current active project ID and recent project list" },
                                { "clear-project", "Clear active project tag so files route by 7 company profiles or category rules" },
                                { "auto-route-on", "Enable real-time background watcher on Downloads and Desktop" },
                                { "auto-route-off", "Pause real-time background watcher" },
                                { "keep-local-on", "Enable Safe Tether: files remain in Downloads for editing while backing up to Google Drive" },
                                { "keep-local-off", "Enable Direct Move: files moved directly to cloud vault to free local space immediately" },
                                { "route [folder] [--keep-local]", "Scan folder, standardize names [CLIENT_ID]_[FORMAT]_[DATE]_[NAME], and route to cloud vault" },
                                { "stash <path> [--route <subfolder>] [--keep-local]", "Standardize name, send to cloud vault, record CapCut tether, and optionally free disk space" },
                                { "restore <key|--all>", "Restore vaulted files back to exact original paths for CapCut/editing" },
                                { "list [filter]", "List vaulted files with categories, sizes, states, and restore locations" },
                                { "clean", "Inspect Desktop & Downloads for clutter and calculate total reclaimable space" },
                                { "browse [dir]", "Browse folder files with size, routing category, and vault status" },
                                { "search <query> [--dir <path>]", "Search vault and local folders for files matching query" },
                                { "open <key|path>", "Open file in default Windows app or reveal in Explorer" },
                                { "rules", "List active keyword/pattern routing rules" },
                                { "add-rule <name> <pattern> <subfolder> [cat]", "Register a new smart routing rule" }
                            }
                        },
                        { "hybrid_routing", "2-Stage architecture: (1) Fuzzy regex word-boundary trigger matching, (2) Canonical output standardization [CLIENT_ID]_[FORMAT]_[DATE]_[ORIGINAL_NAME].[ext]" },
                        { "client_companies", new[] { "DRL (DreLorde)", "LNR (Equipment & Haulage)", "RKB (Couriers)", "BND (Bendeani's)", "EVS (Evolve Signs)", "JLT (Jamark Transport)", "EED (ElevEden Brand)" } },
                        { "safety_shield", "Guaranteed protection for executables, setup installers (.exe, .msi, .iso, .bat), temporary downloads (.crdownload, .part), and lock files." },
                        { "manifest_contract", "locations.json in the vault root stores original_path and size. CapCut links to original local paths. Restoring from Betta guarantees byte-identical files without renaming collisions." }
                    };
                    Console.WriteLine(Ser.Serialize(instructions));
                    return 0;
                }

                if (cmd == "list" || cmd == "ls" || cmd == "l")
                {
                    string filter = args.Length >= 2 ? args[1].ToLowerInvariant() : null;
                    var snap = engine.Snapshot();

                    var list = new List<Dictionary<string, object>>();
                    foreach (var s in snap)
                    {
                        var rule = SmartRouter.FindRule(s.OriginalPath ?? s.Key);
                        string cat = rule != null ? rule.Category : Util.KindOf(Path.GetExtension(s.Key));

                        if (!string.IsNullOrEmpty(filter) && filter != "all")
                        {
                            bool match = s.Key.IndexOf(filter, StringComparison.OrdinalIgnoreCase) >= 0 ||
                                         cat.IndexOf(filter, StringComparison.OrdinalIgnoreCase) >= 0 ||
                                         (s.OriginalPath != null && s.OriginalPath.IndexOf(filter, StringComparison.OrdinalIgnoreCase) >= 0);
                            if (!match) continue;
                        }

                        list.Add(new Dictionary<string, object>
                        {
                            { "key", s.Key },
                            { "size", Util.FormatSize(s.Size) },
                            { "bytes", s.Size },
                            { "state", s.State.ToString() },
                            { "category", cat },
                            { "route", rule != null ? rule.Name : "Default Vault" },
                            { "original", s.OriginalPath },
                            { "stashed_at", s.StashedAt }
                        });
                    }

                    var res = new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "count", list.Count },
                        { "files", list }
                    };
                    Console.WriteLine(Ser.Serialize(res));
                    return 0;
                }

                if (cmd == "stash")
                {
                    if (args.Length < 2)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Missing file path to stash" }));
                        return 1;
                    }
                    string target = args[1];
                    string customSubfolder = null;
                    string customProject = null;
                    for (int i = 2; i < args.Length; i++)
                    {
                        if ((args[i] == "--route" || args[i] == "-r") && i + 1 < args.Length) customSubfolder = args[++i];
                        if ((args[i] == "--project" || args[i] == "-p") && i + 1 < args.Length) customProject = args[++i];
                    }

                    if (!File.Exists(target) && !Directory.Exists(target))
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Path not found: " + target }));
                        return 1;
                    }

                    string activeProj = !string.IsNullOrEmpty(customProject) ? customProject : settings.active_project;
                    if (File.Exists(target))
                    {
                        string oldName = Path.GetFileName(target);
                        string newName = SmartRouter.FormatFileName(oldName, activeProj);
                        if (!string.Equals(oldName, newName, StringComparison.OrdinalIgnoreCase))
                        {
                            string dir = Path.GetDirectoryName(target);
                            string renTarget = Path.Combine(dir, newName);
                            renTarget = AutoRouteWatcher.GetUniqueLocalPath(renTarget);
                            try { File.Move(target, renTarget); target = renTarget; } catch { }
                        }
                    }

                    string sub = !string.IsNullOrEmpty(customSubfolder)
                        ? customSubfolder
                        : SmartRouter.ResolveSubfolder(target, activeProj);

                    bool keepLocal = settings.keep_local_on_route;
                    for (int i = 2; i < args.Length; i++)
                    {
                        if (args[i] == "--keep-local") keepLocal = true;
                        if (args[i] == "--free-local" || args[i] == "--move") keepLocal = false;
                    }

                    var ctx = new OpContext { Token = CancellationToken.None };
                    var r = engine.Stash(new[] { target }, ctx, sub, keepLocal);

                    var res = new Dictionary<string, object>
                    {
                        { "ok", r.Ok > 0 },
                        { "stashed_count", r.Ok },
                        { "failed_count", r.Failed },
                        { "bytes_saved", r.Bytes },
                        { "bytes_formatted", Util.FormatSize(r.Bytes) },
                        { "keep_local", keepLocal },
                        { "state", keepLocal ? "Both" : "InVault" },
                        { "active_project", activeProj },
                        { "subfolder", sub },
                        { "keys", r.Keys },
                        { "vault_destination", Path.Combine(vaultPath, sub ?? "") }
                    };
                    Console.WriteLine(Ser.Serialize(res));
                    return 0;
                }

                if (cmd == "restore")
                {
                    string targetKey = args.Length >= 2 ? args[1] : "--all";
                    var snap = engine.Snapshot();
                    List<string> keysToRestore = new List<string>();

                    if (targetKey == "--all" || targetKey == "-a" || targetKey == "all")
                    {
                        keysToRestore = snap.Select(s => s.Key).ToList();
                    }
                    else
                    {
                        keysToRestore = snap.Where(s => s.Key.IndexOf(targetKey, StringComparison.OrdinalIgnoreCase) >= 0 ||
                                                       (s.OriginalPath != null && s.OriginalPath.IndexOf(targetKey, StringComparison.OrdinalIgnoreCase) >= 0))
                                            .Select(s => s.Key).ToList();
                    }

                    if (keysToRestore.Count == 0)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "No files matched query: " + targetKey }));
                        return 1;
                    }

                    var ctx = new OpContext { Token = CancellationToken.None };
                    var r = engine.Restore(keysToRestore, false, ctx);

                    var res = new Dictionary<string, object>
                    {
                        { "ok", r.Ok > 0 },
                        { "restored_count", r.Ok },
                        { "failed_count", r.Failed },
                        { "keys", keysToRestore }
                    };
                    Console.WriteLine(Ser.Serialize(res));
                    return 0;
                }

                if (cmd == "route")
                {
                    string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                    List<string> scanRoots = new List<string>();
                    string activeProj = settings.active_project;

                    bool keepLocal = settings.keep_local_on_route;
                    for (int i = 1; i < args.Length; i++)
                    {
                        if ((args[i] == "--project" || args[i] == "-p") && i + 1 < args.Length)
                        {
                            activeProj = args[++i];
                        }
                        else if (args[i] == "--keep-local")
                        {
                            keepLocal = true;
                        }
                        else if (args[i] == "--free-local" || args[i] == "--move")
                        {
                            keepLocal = false;
                        }
                        else if (!args[i].StartsWith("-") && Directory.Exists(args[i]))
                        {
                            scanRoots.Add(args[i]);
                        }
                    }

                    if (scanRoots.Count == 0)
                    {
                        scanRoots.Add(Path.Combine(home, "Desktop"));
                        scanRoots.Add(Path.Combine(home, "Downloads"));
                    }

                    int routedCount = 0;
                    long bytesFreed = 0;
                    var actions = new List<Dictionary<string, object>>();

                    foreach (var root in scanRoots)
                    {
                        if (!Directory.Exists(root)) continue;
                        var files = Directory.GetFiles(root);
                        foreach (var f in files)
                        {
                            // 1. Safety Shield: NEVER touch or hijack apps, installers, setup files, drivers, scripts, or lock files
                            if (SmartRouter.IsSafetyShielded(f)) continue;

                            string ext = Path.GetExtension(f);
                            bool isMedia = Util.KindOf(ext) != "Other";
                            var comp = SmartRouter.FindCompany(f, activeProj);
                            var r = SmartRouter.FindRule(f);

                            if (comp != null || r != null || isMedia || (!string.IsNullOrEmpty(activeProj) && root.EndsWith("Downloads", StringComparison.OrdinalIgnoreCase)))
                            {
                                string oldName = Path.GetFileName(f);
                                string newName = SmartRouter.FormatFileName(oldName, activeProj);
                                string targetPath = f;
                                if (!string.Equals(oldName, newName, StringComparison.OrdinalIgnoreCase))
                                {
                                    string dir = Path.GetDirectoryName(f);
                                    string renTarget = Path.Combine(dir, newName);
                                    renTarget = AutoRouteWatcher.GetUniqueLocalPath(renTarget);
                                    try { File.Move(f, renTarget); targetPath = renTarget; } catch { targetPath = f; }
                                }

                                string sub = SmartRouter.ResolveSubfolder(targetPath, activeProj);
                                var ctx = new OpContext { Token = CancellationToken.None };
                                var stashRes = engine.Stash(new[] { targetPath }, ctx, sub, keepLocal);
                                if (stashRes.Ok > 0)
                                {
                                    routedCount += stashRes.Ok;
                                    bytesFreed += stashRes.Bytes;
                                    actions.Add(new Dictionary<string, object>
                                    {
                                        { "file", Path.GetFileName(targetPath) },
                                        { "project", activeProj },
                                        { "subfolder", sub },
                                        { "keep_local", keepLocal },
                                        { "bytes", stashRes.Bytes }
                                    });
                                }
                            }
                        }
                    }

                    var res = new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "active_project", activeProj },
                        { "routed_count", routedCount },
                        { "keep_local", keepLocal },
                        { "freed_bytes", bytesFreed },
                        { "freed_formatted", Util.FormatSize(bytesFreed) },
                        { "actions", actions }
                    };
                    Console.WriteLine(Ser.Serialize(res));
                    return 0;
                }

                if (cmd == "rules")
                {
                    var rules = SmartRouter.LoadRules();
                    Console.WriteLine(Ser.Serialize(new { ok = true, rules = rules }));
                    return 0;
                }

                if (cmd == "add-rule")
                {
                    if (args.Length < 4)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Usage: add-rule <name> <pattern> <subfolder> [<category>]" }));
                        return 1;
                    }
                    string name = args[1];
                    string pat = args[2];
                    string sub = args[3];
                    string cat = args.Length >= 5 ? args[4] : "Custom";

                    SmartRouter.AddRule(name, pat, sub, cat);
                    Console.WriteLine(Ser.Serialize(new { ok = true, message = "Rule registered successfully: " + name }));
                    return 0;
                }

                if (cmd == "browse")
                {
                    string targetDir = args.Length >= 2 ? args[1] : Environment.GetFolderPath(Environment.SpecialFolder.Desktop);
                    if (!Directory.Exists(targetDir))
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Directory not found: " + targetDir }));
                        return 1;
                    }

                    var snap = engine.Snapshot();
                    var vaultedMap = new Dictionary<string, SnapRow>(StringComparer.OrdinalIgnoreCase);
                    foreach (var s in snap)
                    {
                        if (!string.IsNullOrEmpty(s.OriginalPath)) vaultedMap[s.OriginalPath] = s;
                    }

                    var entries = new List<Dictionary<string, object>>();
                    try
                    {
                        var dirInfo = new DirectoryInfo(targetDir);
                        foreach (var sub in dirInfo.GetDirectories().Take(40))
                        {
                            if (sub.Attributes.HasFlag(FileAttributes.Hidden)) continue;
                            entries.Add(new Dictionary<string, object>
                            {
                                { "name", sub.Name },
                                { "type", "directory" },
                                { "path", sub.FullName },
                                { "modified", sub.LastWriteTime.ToString("yyyy-MM-dd HH:mm") }
                            });
                        }

                        foreach (var file in dirInfo.GetFiles().Take(100))
                        {
                            if (file.Attributes.HasFlag(FileAttributes.Hidden)) continue;
                            var rule = SmartRouter.FindRule(file.FullName);
                            SnapRow vRow;
                            bool isVaulted = vaultedMap.TryGetValue(file.FullName, out vRow);

                            entries.Add(new Dictionary<string, object>
                            {
                                { "name", file.Name },
                                { "type", "file" },
                                { "size", Util.FormatSize(file.Length) },
                                { "bytes", file.Length },
                                { "category", rule != null ? rule.Category : Util.KindOf(file.Extension) },
                                { "route_match", rule != null ? rule.Name : null },
                                { "is_vaulted", isVaulted },
                                { "vault_state", isVaulted ? vRow.State.ToString() : null },
                                { "path", file.FullName }
                            });
                        }
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = ex.Message }));
                        return 1;
                    }

                    var res = new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "directory", targetDir },
                        { "count", entries.Count },
                        { "entries", entries }
                    };
                    Console.WriteLine(Ser.Serialize(res));
                    return 0;
                }

                if (cmd == "search")
                {
                    if (args.Length < 2)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Usage: search <query> [--dir <path>]" }));
                        return 1;
                    }
                    string query = args[1];
                    string specificDir = null;
                    for (int i = 2; i < args.Length; i++)
                    {
                        if (args[i] == "--dir" && i + 1 < args.Length) specificDir = args[++i];
                    }

                    var snap = engine.Snapshot();
                    var results = new List<Dictionary<string, object>>();

                    foreach (var s in snap)
                    {
                        if (s.Key.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0 ||
                            (s.OriginalPath != null && s.OriginalPath.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0))
                        {
                            var rule = SmartRouter.FindRule(s.OriginalPath ?? s.Key);
                            results.Add(new Dictionary<string, object>
                            {
                                { "source", "vault" },
                                { "name", s.Key },
                                { "size", Util.FormatSize(s.Size) },
                                { "state", s.State.ToString() },
                                { "original", s.OriginalPath },
                                { "category", rule != null ? rule.Category : Util.KindOf(Path.GetExtension(s.Key)) }
                            });
                        }
                    }

                    List<string> dirsToSearch = new List<string>();
                    if (!string.IsNullOrEmpty(specificDir) && Directory.Exists(specificDir))
                    {
                        dirsToSearch.Add(specificDir);
                    }
                    else
                    {
                        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                        dirsToSearch.Add(Path.Combine(home, "Desktop"));
                        dirsToSearch.Add(Path.Combine(home, "Downloads"));
                    }

                    foreach (var d in dirsToSearch)
                    {
                        if (!Directory.Exists(d)) continue;
                        try
                        {
                            foreach (var f in Directory.GetFiles(d, "*" + query + "*"))
                            {
                                var fi = new FileInfo(f);
                                var rule = SmartRouter.FindRule(f);
                                results.Add(new Dictionary<string, object>
                                {
                                    { "source", "local" },
                                    { "name", fi.Name },
                                    { "size", Util.FormatSize(fi.Length) },
                                    { "state", "OnDisk" },
                                    { "original", fi.FullName },
                                    { "category", rule != null ? rule.Category : Util.KindOf(fi.Extension) }
                                });
                            }
                        }
                        catch { }
                    }

                    var res = new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "query", query },
                        { "count", results.Count },
                        { "results", results }
                    };
                    Console.WriteLine(Ser.Serialize(res));
                    return 0;
                }

                if (cmd == "open")
                {
                    if (args.Length < 2)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Usage: open <key|path>" }));
                        return 1;
                    }
                    string target = args[1];
                    string toOpen = null;
                    if (File.Exists(target)) toOpen = target;
                    else
                    {
                        var snap = engine.Snapshot();
                        var match = snap.FirstOrDefault(s => s.Key.Equals(target, StringComparison.OrdinalIgnoreCase) ||
                                                             (s.OriginalPath != null && s.OriginalPath.Equals(target, StringComparison.OrdinalIgnoreCase)) ||
                                                             s.Key.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0);
                        if (match != null)
                        {
                            if (File.Exists(match.OriginalPath)) toOpen = match.OriginalPath;
                            else if (File.Exists(Path.Combine(vaultPath, match.Key))) toOpen = Path.Combine(vaultPath, match.Key);
                        }
                    }

                    if (toOpen != null && File.Exists(toOpen))
                    {
                        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(toOpen) { UseShellExecute = true });
                        Console.WriteLine(Ser.Serialize(new { ok = true, opened = toOpen }));
                        return 0;
                    }
                    else
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Target file not found: " + target }));
                        return 1;
                    }
                }

                if (cmd == "clean")
                {
                    string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                    var scanDirs = new[] { Path.Combine(home, "Desktop"), Path.Combine(home, "Downloads") };
                    var reclaimable = new List<Dictionary<string, object>>();
                    long totalReclaimableBytes = 0;

                    foreach (var dir in scanDirs)
                    {
                        if (!Directory.Exists(dir)) continue;
                        try
                        {
                            foreach (var f in Directory.GetFiles(dir))
                            {
                                var rule = SmartRouter.FindRule(f);
                                if (rule != null)
                                {
                                    var fi = new FileInfo(f);
                                    totalReclaimableBytes += fi.Length;
                                    reclaimable.Add(new Dictionary<string, object>
                                    {
                                        { "file", fi.Name },
                                        { "size", Util.FormatSize(fi.Length) },
                                        { "bytes", fi.Length },
                                        { "rule", rule.Name },
                                        { "category", rule.Category },
                                        { "path", fi.FullName }
                                    });
                                }
                            }
                        }
                        catch { }
                    }

                    var res = new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "reclaimable_count", reclaimable.Count },
                        { "reclaimable_bytes", totalReclaimableBytes },
                        { "reclaimable_formatted", Util.FormatSize(totalReclaimableBytes) },
                        { "files", reclaimable }
                    };
                    Console.WriteLine(Ser.Serialize(res));
                    return 0;
                }

                if (cmd == "package" || cmd == "zip")
                {
                    if (args.Length < 2)
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Usage: package <folder-path> [--out <output.zip>]" }));
                        return 1;
                    }
                    string srcDir = args[1];
                    string outZip = null;
                    for (int i = 2; i < args.Length; i++)
                    {
                        if (args[i] == "--out" && i + 1 < args.Length) outZip = args[++i];
                    }
                    if (!Directory.Exists(srcDir))
                    {
                        Console.WriteLine(Ser.Serialize(new { ok = false, error = "Directory not found: " + srcDir }));
                        return 1;
                    }
                    string packaged = SmartRouter.PackageProject(srcDir, outZip);
                    var fi = new FileInfo(packaged);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        source_folder = srcDir,
                        package_zip = packaged,
                        size = Util.FormatSize(fi.Length),
                        bytes = fi.Length,
                        message = "Clean ZIP package created successfully. Ready for Google Drive or editor sharing."
                    }));
                    return 0;
                }

                if (cmd == "pipeline" || cmd == "tracker")
                {
                    var summary = SmartRouter.GetPipelineOverview(vaultPath);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        pipeline = summary
                    }));
                    return 0;
                }

                if (cmd == "hermes")
                {
                    string endpoint = args.Length >= 2 ? args[1] : "http://localhost:3000";
                    var status = SmartRouter.GetHermesStatus(endpoint);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        hermes = status
                    }));
                    return 0;
                }

                if (cmd == "obsidian")
                {
                    string vault = args.Length >= 2 ? args[1] : null;
                    var scan = SmartRouter.ScanObsidianVault(vault);
                    Console.WriteLine(Ser.Serialize(new
                    {
                        ok = true,
                        obsidian = scan
                    }));
                    return 0;
                }

                if (cmd == "sync-obsidian" || cmd == "sync-git" || cmd == "sync")
                {
                    var res = SmartRouter.SyncObsidianToGit();
                    Console.WriteLine(Ser.Serialize(res));
                    bool ok = res.ContainsKey("ok") && (bool)res["ok"];
                    return ok ? 0 : 1;
                }

                if (cmd == "help" || cmd == "h" || cmd == "?")
                {
                    var help = new Dictionary<string, object>
                    {
                        { "app", "Betta File Explorer & Pipeline CLI" },
                        { "version", "2.1.0" },
                        { "commands", new Dictionary<string, string>
                            {
                                { "status (s)", "Get vault path, active project, auto-route state, vaulted counts, and free disk space" },
                                { "pipeline (tracker)", "Get ElevEden client project summary, asset counts by role, and pipeline status" },
                                { "package <dir> [--out <zip>]", "Compress any project or coursework folder into a clean .zip package for cloud transfer" },
                                { "sync-obsidian", "Commit and push local Obsidian vault notes to GitHub so your VPS & Hermes can read them" },
                                { "hermes [endpoint]", "Check Hermes Agent Gateway & Server connection status" },
                                { "obsidian [path]", "Scan Obsidian vault notes, briefs, and coursework outlines for Hermes integration" },
                                { "set-project <id>", "Set active project tag (e.g. LNR). New downloads auto-prepended with '<id> - ' and stored in '<Vault>\\<id>\\'" },
                                { "get-project", "Get current active project ID and recent project list" },
                                { "clear-project", "Clear active project tag so files route by 7 company profiles or category rules" },
                                { "auto-route-on", "Enable real-time background watcher on Downloads and Desktop" },
                                { "auto-route-off", "Pause real-time background watcher" },
                                { "keep-local-on", "Enable Safe Tether: files remain in Downloads for editing while backing up to Google Drive" },
                                { "keep-local-off", "Enable Direct Move: files moved directly to cloud vault to free local space immediately" },
                                { "instructions", "Get comprehensive Agent API specifications, 7 companies matrix, and workflow guidance" },
                                { "list [filter] (ls)", "List vaulted files with categories, sizes, states, and restore locations" },
                                { "stash <path> [--route <subfolder>] [--keep-local]", "Move file to cloud vault, format name, record CapCut tether, and optionally free disk space" },
                                { "restore <key|--all>", "Restore vaulted files back to exact original paths for CapCut/editing" },
                                { "route [folder] [--keep-local]", "Auto-route files from Desktop/Downloads into dedicated company/category folders" },
                                { "clean", "Inspect Desktop/Downloads for clutter and calculate total reclaimable space" },
                                { "browse [dir]", "Browse folder files with size, routing category, and vault status" },
                                { "search <query> [--dir <path>]", "Search vault and local folders for files matching query" },
                                { "open <key|path>", "Open file in default Windows app or reveal in Explorer" },
                                { "rules", "List active keyword/pattern routing rules" },
                                { "add-rule <name> <pattern> <subfolder> [cat]", "Register a new smart routing rule" }
                            }
                        }
                    };
                    Console.WriteLine(Ser.Serialize(help));
                    return 0;
                }

                Console.WriteLine(Ser.Serialize(new { ok = false, error = "Unknown command: " + raw }));
                return 1;
            }
            catch (Exception ex)
            {
                Console.WriteLine(Ser.Serialize(new { ok = false, error = ex.Message }));
                return 1;
            }
        }
    }
}
