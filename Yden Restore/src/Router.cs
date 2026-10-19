using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace YdenRestore
{
    public class ClientCompany
    {
        public string Id { get; set; }           // DRL, LNR, RKB, BND, EVS, JLT, EED
        public string Name { get; set; }         // DreLorde Distributors, etc.
        public string BaseFolder { get; set; }   // Clients\DreLorde Distributors, etc.
        public List<string> Keywords { get; set; }
        public List<string> ShortAcronyms { get; set; }

        public ClientCompany()
        {
            Keywords = new List<string>();
            ShortAcronyms = new List<string>();
        }

        public bool Matches(string fileName)
        {
            if (string.IsNullOrEmpty(fileName)) return false;
            string fn = fileName.ToLowerInvariant();

            // 1. Check multi-word and long trigger keywords (case-insensitive substring)
            foreach (var kw in Keywords)
            {
                if (string.IsNullOrEmpty(kw)) continue;
                if (fn.Contains(kw.ToLowerInvariant())) return true;
            }

            // 2. Check short acronyms using word boundaries / delimiters so "children" doesn't match "dre"
            foreach (var ac in ShortAcronyms)
            {
                if (string.IsNullOrEmpty(ac)) continue;
                string cleanAc = Regex.Escape(ac.ToLowerInvariant());
                string pattern = @"(^|[\s\-_0-9\(\)\[\]\.])" + cleanAc + @"([\s\-_0-9\(\)\[\]\.]|$)";
                if (Regex.IsMatch(fn, pattern, RegexOptions.IgnoreCase)) return true;
            }

            return false;
        }

        public string ResolveSubfolder(string ext, string fileName)
        {
            string e = (ext ?? "").ToLowerInvariant();
            string fn = (fileName ?? "").ToLowerInvariant();

            switch (Id)
            {
                case "DRL":
                    if (SmartRouter.IsVideo(e)) return Path.Combine(BaseFolder, "Videos");
                    if (SmartRouter.IsProject(e)) return Path.Combine(BaseFolder, "Project Files");
                    if (SmartRouter.IsAudio(e)) return Path.Combine(BaseFolder, "Audio");
                    return Path.Combine(BaseFolder, "Videos");

                case "LNR":
                    if (fn.Contains("approved") || fn.Contains("export") || fn.Contains("final") || fn.Contains("master"))
                        return Path.Combine(BaseFolder, "Approved Exports");
                    if (fn.Contains("raw") || fn.Contains("b-roll") || SmartRouter.IsImage(e))
                        return Path.Combine(BaseFolder, "Raw Footage");
                    if (SmartRouter.IsVideo(e) || SmartRouter.IsAudio(e))
                        return Path.Combine(BaseFolder, "Reels & Videos");
                    return Path.Combine(BaseFolder, "Reels & Videos");

                case "RKB":
                    if (SmartRouter.IsVideo(e)) return Path.Combine(BaseFolder, "Social Exports");
                    return Path.Combine(BaseFolder, "Brand Assets");

                case "BND":
                    if (SmartRouter.IsAudio(e)) return Path.Combine(BaseFolder, "Audio");
                    if (SmartRouter.IsVideo(e)) return Path.Combine(BaseFolder, "Edited Reels");
                    return Path.Combine(BaseFolder, "Edited Reels");

                case "EVS":
                    return Path.Combine(BaseFolder, "Mockups & Videos");

                case "JLT":
                    return Path.Combine(BaseFolder, "VIP Transport Reels");

                case "EED":
                    if (SmartRouter.IsDoc(e)) return Path.Combine(BaseFolder, "Docs");
                    return Path.Combine(BaseFolder, "Content");

                default:
                    return BaseFolder;
            }
        }
    }

    public class RouteRule
    {
        public string Name { get; set; }
        public string Description { get; set; }
        public List<string> Patterns { get; set; }
        public string Subfolder { get; set; }
        public string Category { get; set; }

        public RouteRule()
        {
            Patterns = new List<string>();
        }

        public bool Matches(string filePath)
        {
            if (string.IsNullOrEmpty(filePath)) return false;
            string fileName = Path.GetFileName(filePath);
            string ext = Path.GetExtension(filePath);

            foreach (string pat in Patterns)
            {
                if (string.IsNullOrEmpty(pat)) continue;
                string p = pat.Trim();
                if (p.StartsWith("*."))
                {
                    if (ext.Equals(p.Substring(1), StringComparison.OrdinalIgnoreCase)) return true;
                }
                else if (p.StartsWith("."))
                {
                    if (ext.Equals(p, StringComparison.OrdinalIgnoreCase)) return true;
                }
                else if (p.Contains("*"))
                {
                    string regex = "^" + Regex.Escape(p).Replace("\\*", ".*") + "$";
                    if (Regex.IsMatch(fileName, regex, RegexOptions.IgnoreCase)) return true;
                }
                else
                {
                    string pattern = @"(^|[\s\-_0-9\(\)\[\]\.])" + Regex.Escape(p) + @"([\s\-_0-9\(\)\[\]\.]|$)";
                    if (Regex.IsMatch(fileName, pattern, RegexOptions.IgnoreCase) || fileName.IndexOf(p, StringComparison.OrdinalIgnoreCase) >= 0)
                        return true;
                }
            }
            return false;
        }
    }

    public class RouterConfig
    {
        public List<RouteRule> Rules { get; set; }
        public List<ClientCompany> Companies { get; set; }

        public RouterConfig()
        {
            Rules = new List<RouteRule>();
            Companies = new List<ClientCompany>();
        }
    }

    public class RoutingMemoryEntry
    {
        public string ClientId { get; set; }
        public string FileName { get; set; }
        public string Title { get; set; }
        public string FileTimestamp { get; set; }
        public string RoutedAt { get; set; }
    }

    public static class SmartRouter
    {
        static readonly JavaScriptSerializer Ser = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        public static string ConfigFile { get { return Path.Combine(Paths.DataDir, "routes.json"); } }

        public static bool IsVideo(string ext)
        {
            string[] v = { ".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".wmv", ".flv" };
            return v.Contains(ext.ToLowerInvariant());
        }

        public static bool IsAudio(string ext)
        {
            string[] a = { ".mp3", ".wav", ".aac", ".m4a", ".flac", ".ogg", ".wma", ".aiff" };
            return a.Contains(ext.ToLowerInvariant());
        }

        public static bool IsImage(string ext)
        {
            string[] img = { ".png", ".jpg", ".jpeg", ".webp", ".psd", ".svg", ".bmp", ".gif", ".tiff" };
            return img.Contains(ext.ToLowerInvariant());
        }

        public static bool IsProject(string ext)
        {
            string[] prj = { ".prproj", ".drp", ".capcut", ".aep", ".psd", ".ai", ".zip", ".rar", ".7z" };
            return prj.Contains(ext.ToLowerInvariant());
        }

        public static bool IsDoc(string ext)
        {
            string[] d = { ".pdf", ".docx", ".doc", ".txt", ".md", ".pptx", ".xlsx", ".csv" };
            return d.Contains(ext.ToLowerInvariant());
        }

        public static bool IsArchive(string ext)
        {
            string[] arc = { ".zip", ".rar", ".7z", ".tar", ".gz" };
            return arc.Contains(ext.ToLowerInvariant());
        }

        public static string FormatCode(string ext)
        {
            if (IsVideo(ext)) return "VID";
            if (IsAudio(ext)) return "AUD";
            if (IsImage(ext)) return "IMG";
            if (IsProject(ext)) return "PRJ";
            if (IsDoc(ext)) return "DOC";
            return "AST";
        }

        // ================= SAFETY SHIELD =================
        // Ensures apps, installers, setup files, scripts, and system lock files are NEVER hijacked or auto-routed
        public static bool IsSafetyShielded(string path)
        {
            if (string.IsNullOrEmpty(path)) return true;
            string ext = Path.GetExtension(path).ToLowerInvariant();
            string name = Path.GetFileName(path).ToLowerInvariant();

            // 1. Executable and dangerous extensions
            string[] unsafeExts = {
                ".exe", ".msi", ".bat", ".cmd", ".ps1", ".vbs", ".reg",
                ".dll", ".sys", ".ini", ".lnk", ".iso", ".dmg", ".pkg",
                ".appx", ".msix", ".torrent", ".crdownload", ".tmp", ".part", ".opdownload", ".download", ".yden-part"
            };
            if (unsafeExts.Contains(ext)) return true;

            // 2. Lock files, dotfiles & browser unconfirmed downloads
            if (name.StartsWith("~") || name.StartsWith(".") || name.StartsWith("unconfirmed")) return true;

            // 3. Known app / installer / update packages
            string[] installerKeywords = { "setup", "installer", "install", "update", "patch", "driver", "chrome", "firefox", "vlc", "antigravity" };
            foreach (var kw in installerKeywords)
            {
                if (name.Contains(kw) && (ext == ".zip" || ext == ".rar" || ext == ".7z" || ext == ".tar" || ext == ".gz"))
                    return true;
            }

            return false;
        }

        // ================= 7 CLIENT COMPANIES =================
        public static List<ClientCompany> GetDefaultCompanies()
        {
            return new List<ClientCompany>
            {
                new ClientCompany
                {
                    Id = "DRL",
                    Name = "DreLorde Distributors",
                    BaseFolder = @"Clients\DreLorde Distributors",
                    ShortAcronyms = new List<string> { "dre", "dld", "r13", "r16", "r26", "r29", "st1", "st2" },
                    Keywords = new List<string> { "drelorde", "drelord", "drellard", "dre lorde", "dre lord", "nvtty" }
                },
                new ClientCompany
                {
                    Id = "LNR",
                    Name = "LNR Equipment & Haulage",
                    BaseFolder = @"Clients\LNR Equipment & Haulage",
                    ShortAcronyms = new List<string> { "lnr", "t1", "t2", "e-t3", "v03", "v04", "v09", "v10", "v11", "th", "th1", "th2", "th3", "th4", "th5", "th6", "th7", "th8", "th9", "th10" },
                    Keywords = new List<string> { "lnr haulage", "lnr equipment", "haulage", "crane", "boom lift", "bucket truck", "scissor lift", "piece 2", "piece 4", "piece 8", "piece 9", "piece 11", "piece 12", "talking head" }
                },
                new ClientCompany
                {
                    Id = "RKB",
                    Name = "RKB Couriers",
                    BaseFolder = @"Clients\RKB Couriers",
                    ShortAcronyms = new List<string> { "rkb", "s2", "s4", "s5" },
                    Keywords = new List<string> { "rkb couriers", "rkb courier", "rkb ranking", "amazon import", "cart to your door", "unboxing the savings" }
                },
                new ClientCompany
                {
                    Id = "BND",
                    Name = "Bendeani's Events",
                    BaseFolder = @"Clients\Bendeanis Events",
                    ShortAcronyms = new List<string> { "bnd", "ben" },
                    Keywords = new List<string> { "bendeani", "bendeanis", "bendeani's", "bendeani events", "reel 6", "reel 8", "reel 9", "reel 13", "reel 14", "diy decor", "decor vs bendeani", "bride came to me", "popped the question" }
                },
                new ClientCompany
                {
                    Id = "EVS",
                    Name = "Evolve Signs",
                    BaseFolder = @"Clients\Evolve Signs",
                    ShortAcronyms = new List<string> { "evs", "evo" },
                    Keywords = new List<string> { "evolve", "evolve signs", "corner shop vs that", "blank space to branded", "this storefront vs that", "vehicle is blank" }
                },
                new ClientCompany
                {
                    Id = "JLT",
                    Name = "Jamark Luxury Transport",
                    BaseFolder = @"Clients\Jamark Luxury Transport",
                    ShortAcronyms = new List<string> { "jlt", "jmk" },
                    Keywords = new List<string> { "jamark", "jamark luxury", "luxury transport", "add-on a2", "add-on a3", "add-on a5", "vybz kartel", "reel 15", "chauffeur" }
                },
                new ClientCompany
                {
                    Id = "EED",
                    Name = "ElevEden (Brand)",
                    BaseFolder = @"Internal\ElevEden Brand",
                    ShortAcronyms = new List<string> { "eed", "ele", "bot" },
                    Keywords = new List<string> { "eleveden", "elev eden", "eleveden_don't follow", "don't follow the norm", "jahtara", "jahtaria", "tracker", "agency" }
                }
            };
        }

        public static List<RouteRule> GetDefaultRules()
        {
            return new List<RouteRule>
            {
                new RouteRule
                {
                    Name = "CapCut & Equipment Videos",
                    Description = "Client footage, bucket trucks, cranes, boom lifts, and video edits",
                    Category = "Video",
                    Subfolder = @"Clients\LNR Equipment & Haulage\Reels & Videos",
                    Patterns = new List<string> { "*.mp4", "*.mov", "*.mkv", "*.avi", "T1", "T2", "e-T3", "Crane", "Bucket", "Scissor", "Rent vs Own", "B-roll", "CapCut" }
                },
                new RouteRule
                {
                    Name = "School & UWI Coursework",
                    Description = "University coursework, labs, assignments, and academic papers",
                    Category = "School",
                    Subfolder = @"School\UWI Coursework",
                    Patterns = new List<string> { "620181663", "Lab", "comp2130", "fund1014", "IA", "Internal Assessment", ".c", ".cpp", "uwipossible" }
                },
                new RouteRule
                {
                    Name = "ElevEden Platform & Brand Assets",
                    Description = "ElevEden bots, brand assets, logos, dossiers, and manuals",
                    Category = "Brand",
                    Subfolder = @"Internal\ElevEden Brand\Content",
                    Patterns = new List<string> { "Eden", "ElevEden", "EdenPulse", "Adriel", "Valuation", "Dossier", "Manual" }
                },
                new RouteRule
                {
                    Name = "Images & Visual Assets",
                    Description = "AI images, graphics, PNGs, and creative photos",
                    Category = "Image",
                    Subfolder = @"Images\Vault",
                    Patterns = new List<string> { "*.png", "*.jpg", "*.jpeg", "*.webp", "*.psd", "*.svg", "Gemini_Generated" }
                },
                new RouteRule
                {
                    Name = "Audio & Voiceovers",
                    Description = "Soundtracks, beats, voiceovers, and audio assets",
                    Category = "Audio",
                    Subfolder = @"Audio\Vault",
                    Patterns = new List<string> { "*.mp3", "*.wav", "*.aac", "*.m4a", "*.flac" }
                }
            };
        }

        public static List<ClientCompany> LoadCompanies()
        {
            try
            {
                if (File.Exists(ConfigFile))
                {
                    var cfg = Ser.Deserialize<RouterConfig>(File.ReadAllText(ConfigFile));
                    if (cfg != null && cfg.Companies != null && cfg.Companies.Count > 0) return cfg.Companies;
                }
            }
            catch { }
            return GetDefaultCompanies();
        }

        public static List<RouteRule> LoadRules()
        {
            try
            {
                if (File.Exists(ConfigFile))
                {
                    var cfg = Ser.Deserialize<RouterConfig>(File.ReadAllText(ConfigFile));
                    if (cfg != null && cfg.Rules != null && cfg.Rules.Count > 0) return cfg.Rules;
                }
            }
            catch { }
            return GetDefaultRules();
        }

        public static void SaveConfig(RouterConfig cfg)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(ConfigFile));
                File.WriteAllText(ConfigFile, Ser.Serialize(cfg));
            }
            catch { }
        }

        public static void AddRule(string name, string pattern, string subfolder, string category = "Custom")
        {
            var cfg = new RouterConfig { Companies = LoadCompanies(), Rules = LoadRules() };
            var patterns = pattern.Split(new[] { ';', ',' }, StringSplitOptions.RemoveEmptyEntries).Select(p => p.Trim()).ToList();
            cfg.Rules.Add(new RouteRule
            {
                Name = name,
                Patterns = patterns,
                Subfolder = subfolder,
                Category = category,
                Description = "Custom rule added via API"
            });
            SaveConfig(cfg);
        }

        // ================= STAGE 1: INPUT MATCH LAYER =================
        public static ClientCompany FindCompany(string filePath, string activeProject = null)
        {
            if (string.IsNullOrEmpty(filePath)) return null;
            string fn = Path.GetFileName(filePath);
            var companies = LoadCompanies();

            // 1. Direct match with trigger keywords / regex
            foreach (var comp in companies)
            {
                if (comp.Matches(fn)) return comp;
            }

            // 2. Active project override / fallback if set
            if (!string.IsNullOrEmpty(activeProject))
            {
                string p = activeProject.Trim().ToUpperInvariant();
                var match = companies.FirstOrDefault(c => c.Id.Equals(p, StringComparison.OrdinalIgnoreCase) ||
                                                          c.Name.IndexOf(p, StringComparison.OrdinalIgnoreCase) >= 0);
                if (match != null) return match;
            }

            return null;
        }

        public static RouteRule FindRule(string filePath)
        {
            var rules = LoadRules();
            foreach (var r in rules)
            {
                if (r.Matches(filePath)) return r;
            }
            return null;
        }

        // ================= FAST MULTIMODAL AI PROBING =================
        // Shell Image Factory COM definition to extract video & image thumbnails in milliseconds
        [ComImport]
        [Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IShellItemImageFactory
        {
            [PreserveSig]
            int GetImage([In, MarshalAs(UnmanagedType.Struct)] SIZE size, [In] int flags, [Out] out IntPtr phbm);
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct SIZE
        {
            public int cx;
            public int cy;
            public SIZE(int cx, int cy) { this.cx = cx; this.cy = cy; }
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern int SHCreateItemFromParsingName(
            [MarshalAs(UnmanagedType.LPWStr)] string pszPath,
            IntPtr pbc,
            [In, MarshalAs(UnmanagedType.LPStruct)] Guid riid,
            [Out, MarshalAs(UnmanagedType.Interface)] out object ppv);

        [DllImport("gdi32.dll")]
        private static extern bool DeleteObject(IntPtr hObject);

        public static byte[] ExtractThumbnailJpeg(string filePath, int maxDimension = 320)
        {
            try
            {
                Guid uuid = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
                object item;
                int hr = SHCreateItemFromParsingName(filePath, IntPtr.Zero, uuid, out item);
                if (hr == 0 && item is IShellItemImageFactory)
                {
                    var factory = (IShellItemImageFactory)item;
                    IntPtr hBitmap;
                    hr = factory.GetImage(new SIZE(maxDimension, maxDimension), 0x00, out hBitmap);
                    if (hr == 0 && hBitmap != IntPtr.Zero)
                    {
                        try
                        {
                            using (var bmp = System.Drawing.Image.FromHbitmap(hBitmap))
                            using (var ms = new MemoryStream())
                            {
                                var encoder = GetEncoder(ImageFormat.Jpeg);
                                if (encoder != null)
                                {
                                    var encParams = new EncoderParameters(1);
                                    encParams.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 65L);
                                    bmp.Save(ms, encoder, encParams);
                                }
                                else
                                {
                                    bmp.Save(ms, ImageFormat.Jpeg);
                                }
                                return ms.ToArray();
                            }
                        }
                        finally
                        {
                            DeleteObject(hBitmap);
                        }
                    }
                }
            }
            catch { }

            try
            {
                string ext = Path.GetExtension(filePath).ToLowerInvariant();
                if (IsImage(ext))
                {
                    using (var img = System.Drawing.Image.FromFile(filePath))
                    using (var ms = new MemoryStream())
                    {
                        img.Save(ms, ImageFormat.Jpeg);
                        return ms.ToArray();
                    }
                }
            }
            catch { }

            return null;
        }

        private static ImageCodecInfo GetEncoder(ImageFormat format)
        {
            ImageCodecInfo[] codecs = ImageCodecInfo.GetImageDecoders();
            foreach (ImageCodecInfo codec in codecs)
            {
                if (codec.FormatID == format.Guid) return codec;
            }
            return null;
        }

        public static string ExtractAudioSummary(string filePath)
        {
            try
            {
                byte[] header = new byte[Math.Min(4096, (int)new FileInfo(filePath).Length)];
                using (var fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    fs.Read(header, 0, header.Length);
                }
                var sb = new StringBuilder();
                foreach (byte b in header)
                {
                    if ((b >= 32 && b <= 126) || b == 10 || b == 13) sb.Append((char)b);
                }
                return sb.ToString();
            }
            catch { return ""; }
        }

        public static string MemoryFile { get { return Path.Combine(Paths.DataDir, "routing_memory.json"); } }

        public static List<RoutingMemoryEntry> LoadMemory()
        {
            try
            {
                if (File.Exists(MemoryFile))
                {
                    var list = Ser.Deserialize<List<RoutingMemoryEntry>>(File.ReadAllText(MemoryFile));
                    if (list != null) return list;
                }
            }
            catch { }
            return new List<RoutingMemoryEntry>();
        }

        public static void RecordMemory(string clientId, string filePath, string title)
        {
            if (string.IsNullOrEmpty(clientId) || clientId == "UNKNOWN" || string.IsNullOrEmpty(filePath)) return;
            try
            {
                var list = LoadMemory();
                DateTime fileTime = DateTime.Now;
                try
                {
                    if (File.Exists(filePath))
                    {
                        var fi = new FileInfo(filePath);
                        fileTime = fi.LastWriteTime < fi.CreationTime ? fi.LastWriteTime : fi.CreationTime;
                    }
                }
                catch { }

                list.RemoveAll(x => string.Equals(x.FileName, Path.GetFileName(filePath), StringComparison.OrdinalIgnoreCase));

                var entry = new RoutingMemoryEntry
                {
                    ClientId = clientId,
                    FileName = Path.GetFileName(filePath),
                    Title = title ?? Path.GetFileNameWithoutExtension(filePath),
                    FileTimestamp = fileTime.ToString("yyyy-MM-dd HH:mm:ss"),
                    RoutedAt = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")
                };

                list.Insert(0, entry);
                if (list.Count > 40) list = list.Take(40).ToList();
                Directory.CreateDirectory(Path.GetDirectoryName(MemoryFile));
                File.WriteAllText(MemoryFile, Ser.Serialize(list));
            }
            catch { }
        }

        public static string GetRecentMemorySummary(string filePath)
        {
            try
            {
                var list = LoadMemory();
                if (list == null || list.Count == 0) return "";

                DateTime targetTime = DateTime.Now;
                try
                {
                    if (File.Exists(filePath))
                    {
                        var fi = new FileInfo(filePath);
                        targetTime = fi.LastWriteTime < fi.CreationTime ? fi.LastWriteTime : fi.CreationTime;
                    }
                }
                catch { }

                var relevant = new List<string>();
                foreach (var m in list.Take(10))
                {
                    DateTime mTime;
                    DateTime rTime;
                    bool hasFileTime = DateTime.TryParse(m.FileTimestamp, out mTime);
                    bool hasRoutedTime = DateTime.TryParse(m.RoutedAt, out rTime);

                    bool nearFileTime = hasFileTime && Math.Abs((targetTime - mTime).TotalHours) <= 4.0;
                    bool recentlyRouted = hasRoutedTime && (DateTime.Now - rTime).TotalHours <= 3.0;

                    if (nearFileTime || recentlyRouted)
                    {
                        relevant.Add(string.Format("- Client {0}: '{1}' (File timestamp: {2}, routed: {3})", m.ClientId, m.Title, m.FileTimestamp, m.RoutedAt));
                    }
                }

                if (relevant.Count > 0)
                {
                    var sb = new StringBuilder();
                    sb.AppendLine("Active Session / Temporal Routing Memory (Files shot/routed in same window):");
                    foreach (var r in relevant.Take(5)) sb.AppendLine(r);
                    sb.AppendLine("TEMPORAL HEURISTIC: If this candidate file shares project themes, visual elements (e.g. hotel, resort, site work, construction), or was shot in the same session as the recent items above, strongly favor the same client.");
                    return sb.ToString();
                }
            }
            catch { }
            return "";
        }

        public static ClientCompany FindCompanyWithMemory(string filePath, string activeProject = null)
        {
            var comp = FindCompany(filePath, activeProject);
            if (comp != null) return comp;

            try
            {
                var list = LoadMemory();
                if (list != null && list.Count > 0 && File.Exists(filePath))
                {
                    var fi = new FileInfo(filePath);
                    DateTime fileTime = fi.LastWriteTime < fi.CreationTime ? fi.LastWriteTime : fi.CreationTime;

                    foreach (var m in list.Take(5))
                    {
                        DateTime mTime;
                        bool hasFileTime = DateTime.TryParse(m.FileTimestamp, out mTime);
                        if (hasFileTime && Math.Abs((fileTime - mTime).TotalMinutes) <= 45.0)
                        {
                            var companies = LoadCompanies();
                            var match = companies.FirstOrDefault(c => c.Id == m.ClientId);
                            if (match != null) return match;
                        }
                    }
                }
            }
            catch { }
            return null;
        }

        public static ClientCompany ClassifyWithGemini(string filePath, string apiKey, out string cleanTitle)
        {
            cleanTitle = null;
            if (string.IsNullOrEmpty(apiKey) || !File.Exists(filePath)) return null;

            try
            {
                string ext = Path.GetExtension(filePath).ToLowerInvariant();
                byte[] jpegBytes = ExtractThumbnailJpeg(filePath);
                string audioText = IsAudio(ext) ? ExtractAudioSummary(filePath) : "";
                string memSummary = GetRecentMemorySummary(filePath);

                string prompt = "You are an AI media router for ElevEden. Clients:\n" +
                                "- DRL: DreLorde Distributors (wholesale food, goods, retail)\n" +
                                "- LNR: LNR Equipment & Haulage (cranes, boom lifts, bucket trucks, scissor lifts, heavy equipment haulage. VISUAL RULE: Presenter/spokesperson is a young Black man with a beard wearing an orange high-vis reflective safety vest holding a mic in front of cranes/lifts. File codes: TH, TH1, TH2, T1, T2, Piece). If this man or an orange safety vest is visible, it is ALWAYS LNR!\n" +
                                "- RKB: RKB Couriers (package delivery, shipping, Amazon door delivery)\n" +
                                "- BND: Bendeani's Events (weddings, floral decor, parties, celebrations)\n" +
                                "- EVS: Evolve Signs (storefront signage, vehicle branding, vinyl wraps)\n" +
                                "- JLT: Jamark Luxury Transport (chauffeurs in suits/formal wear, luxury Mercedes/BMW airport transfers, executive transport)\n" +
                                "- EED: ElevEden (internal AI platform, tech, agency)\n\n" +
                                (string.IsNullOrEmpty(memSummary) ? "" : memSummary + "\n") +
                                "Filename: " + Path.GetFileName(filePath) + "\n" +
                                (string.IsNullOrEmpty(audioText) ? "" : "Audio metadata: " + audioText.Substring(0, Math.Min(200, audioText.Length)) + "\n") +
                                "Which client does this belong to? Reply in JSON only: {\"client_id\":\"ID\",\"confidence\":0.9,\"clean_title\":\"Short_Title\"}";

                var parts = new List<object>();
                parts.Add(new Dictionary<string, object> { { "text", prompt } });

                if (jpegBytes != null && jpegBytes.Length > 0)
                {
                    parts.Add(new Dictionary<string, object>
                    {
                        { "inlineData", new Dictionary<string, object>
                            {
                                { "mimeType", "image/jpeg" },
                                { "data", Convert.ToBase64String(jpegBytes) }
                            }
                        }
                    });
                }

                var reqObj = new Dictionary<string, object>
                {
                    { "contents", new[] { new Dictionary<string, object> { { "parts", parts } } } },
                    { "generationConfig", new Dictionary<string, object>
                        {
                            { "responseMimeType", "application/json" },
                            { "temperature", 0.1 }
                        }
                    }
                };

                string jsonBody = Ser.Serialize(reqObj);
                string[] models = new[] { "gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite" };

                ServicePointManager.Expect100Continue = false;
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)3072;

                foreach (string mod in models)
                {
                    try
                    {
                        string url = "https://generativelanguage.googleapis.com/v1beta/models/" + mod + ":generateContent?key=" + apiKey.Trim();

                        var http = (HttpWebRequest)WebRequest.Create(url);
                        http.Method = "POST";
                        http.ContentType = "application/json";
                        http.Timeout = 20000;
                        http.ReadWriteTimeout = 20000;
                        http.KeepAlive = false;

                        byte[] postData = Encoding.UTF8.GetBytes(jsonBody);
                        http.ContentLength = postData.Length;
                        using (var reqStream = http.GetRequestStream())
                        {
                            reqStream.Write(postData, 0, postData.Length);
                        }

                        using (var resp = (HttpWebResponse)http.GetResponse())
                        using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                        {
                            string respJson = reader.ReadToEnd();
                            var dict = Ser.Deserialize<Dictionary<string, object>>(respJson);
                            if (dict != null && dict.ContainsKey("candidates"))
                            {
                                var cands = dict["candidates"] as System.Collections.ArrayList;
                                if (cands != null && cands.Count > 0)
                                {
                                    var cand = cands[0] as Dictionary<string, object>;
                                    var content = cand != null && cand.ContainsKey("content") ? cand["content"] as Dictionary<string, object> : null;
                                    var rParts = content != null && content.ContainsKey("parts") ? content["parts"] as System.Collections.ArrayList : null;
                                    if (rParts != null && rParts.Count > 0)
                                    {
                                        var firstPart = rParts[0] as Dictionary<string, object>;
                                        string answerText = firstPart != null && firstPart.ContainsKey("text") ? (string)firstPart["text"] : null;
                                        if (!string.IsNullOrEmpty(answerText))
                                        {
                                            var aiRes = Ser.Deserialize<Dictionary<string, object>>(answerText);
                                            if (aiRes != null && aiRes.ContainsKey("client_id"))
                                            {
                                                string cid = Convert.ToString(aiRes["client_id"]).Trim().ToUpperInvariant();
                                                if (aiRes.ContainsKey("clean_title"))
                                                {
                                                    cleanTitle = Convert.ToString(aiRes["clean_title"]);
                                                }
                                                var companies = LoadCompanies();
                                                var match = companies.FirstOrDefault(c => c.Id == cid);
                                                if (match != null)
                                                {
                                                    RecordMemory(cid, filePath, cleanTitle);
                                                    return match;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        break;
                    }
                    catch (WebException wex)
                    {
                        string details = "";
                        try
                        {
                            if (wex.Response != null)
                            {
                                using (var s = wex.Response.GetResponseStream())
                                using (var r = new StreamReader(s))
                                    details = " -> " + r.ReadToEnd();
                            }
                        }
                        catch { }
                        try { File.AppendAllText(Path.Combine(Paths.DataDir, "error.log"), DateTime.Now + " [GeminiAI " + mod + "] " + wex.Message + details + "\r\n"); } catch { }
                    }
                }
            }
            catch (Exception ex)
            {
                try { File.AppendAllText(Path.Combine(Paths.DataDir, "error.log"), DateTime.Now + " [GeminiAI] " + ex.Message + "\r\n"); } catch { }
            }

            return null;
        }

        // ================= STAGE 2: OUTPUT STANDARDIZATION LAYER =================
        public static string FormatFileName(string originalName, string activeProject = null)
        {
            if (string.IsNullOrEmpty(originalName)) return originalName;

            string ext = Path.GetExtension(originalName);
            string stem = Path.GetFileNameWithoutExtension(originalName);
            string dateStr = DateTime.Now.ToString("yyyyMMdd");

            // 1. Clean Gemini Generated Image names
            if (stem.StartsWith("Gemini_Generated_Image_", StringComparison.OrdinalIgnoreCase))
            {
                string hash = stem.Substring("Gemini_Generated_Image_".Length);
                if (hash.Length > 8) hash = hash.Substring(0, 8);
                stem = "Gemini_Image_" + hash;
            }

            // 2. Clean WhatsApp filenames and preserve date
            var waMatch = Regex.Match(stem, @"^WhatsApp\s+(Image|Video)\s+(\d{4})-(\d{2})-(\d{2})\s+at\s+([\d\.]+)(?:\s+(AM|PM))?", RegexOptions.IgnoreCase);
            if (waMatch.Success)
            {
                string kind = waMatch.Groups[1].Value;
                dateStr = waMatch.Groups[2].Value + waMatch.Groups[3].Value + waMatch.Groups[4].Value;
                stem = "WhatsApp_" + kind;
            }

            // 3. Clean UUID / Copy prefixes
            var copyMatch = Regex.Match(stem, @"^copy_([0-9a-f]{8})-[0-9a-f]{4}", RegexOptions.IgnoreCase);
            if (copyMatch.Success)
            {
                stem = "Clip_" + copyMatch.Groups[1].Value;
            }

            // 4. Identify Client Company
            var comp = FindCompany(originalName, activeProject);
            string companyId = comp != null ? comp.Id : (!string.IsNullOrEmpty(activeProject) ? activeProject.Trim().ToUpperInvariant() : "UNKNOWN");
            string format = FormatCode(ext);

            // Clean existing repeated prefix if already present (e.g., "LNR - " or "LNR_VID_")
            stem = Regex.Replace(stem, @"^(" + Regex.Escape(companyId) + @")[\s_\-]+(VID|AUD|IMG|PRJ|DOC|AST)?[\s_\-]*(\d{8})?[\s_\-]*", "", RegexOptions.IgnoreCase);

            // Sanitize invalid filename characters and spaces
            stem = stem.Replace(' ', '_');
            foreach (char c in Path.GetInvalidFileNameChars()) stem = stem.Replace(c, '_');
            stem = Regex.Replace(stem, @"_+", "_").Trim('_');

            if (string.IsNullOrEmpty(stem)) stem = "Asset";

            // Standardized formula: [CLIENT_ID]_[FORMAT]_[DATE]_[ORIGINAL_NAME].[ext]
            return string.Format("{0}_{1}_{2}_{3}{4}", companyId, format, dateStr, stem, ext);
        }

        // ================= TARGET SUBFOLDER RESOLUTION =================
        public static string ResolveSubfolder(string filePath, string activeProject = null)
        {
            if (string.IsNullOrEmpty(filePath)) return "_Unsorted";

            string ext = Path.GetExtension(filePath);
            var comp = FindCompany(filePath, activeProject);
            if (comp != null)
            {
                return comp.ResolveSubfolder(ext, Path.GetFileName(filePath));
            }

            // Fallback to rules
            var rule = FindRule(filePath);
            if (rule != null && !string.IsNullOrEmpty(rule.Subfolder))
            {
                return rule.Subfolder;
            }

            // Catch-all: organize by Type
            string typeFolder = "Other";
            if (IsVideo(ext)) typeFolder = "Videos";
            else if (IsAudio(ext)) typeFolder = "Audio";
            else if (IsProject(ext)) typeFolder = "Projects";
            else if (IsImage(ext)) typeFolder = "Images";
            else if (IsDoc(ext)) typeFolder = "Documents";

            return Path.Combine("_Unsorted", typeFolder);
        }

        // ================= LOCAL FOLDER ROUTING ENGINE =================
        // Routes directly into local folders based on Name, Type, and AI Multimodal Data
        public class LocalRouteResult
        {
            public bool Ok { get; set; }
            public string SourcePath { get; set; }
            public string DestinationPath { get; set; }
            public string ClientId { get; set; }
            public string Category { get; set; }
            public string Error { get; set; }
        }

        public static LocalRouteResult RouteLocal(string sourcePath, string localRoot, string activeProject = null, string apiKey = null, bool move = false)
        {
            var res = new LocalRouteResult { SourcePath = sourcePath };
            bool isDir = Directory.Exists(sourcePath);
            if (!File.Exists(sourcePath) && !isDir)
            {
                res.Error = "File or folder not found: " + sourcePath;
                return res;
            }

            try
            {
                if (string.IsNullOrEmpty(localRoot))
                {
                    localRoot = Paths.DefaultLocalDestination;
                }

                if (isDir)
                {
                    // Handle entire project/coursework folder: Package into clean .zip archive and route to project destination
                    string folderName = new DirectoryInfo(sourcePath).Name;
                    var compDir = FindCompany(folderName, activeProject);
                    string compId = compDir != null ? compDir.Id : (!string.IsNullOrEmpty(activeProject) ? activeProject.Trim().ToUpperInvariant() : "PROJECT");
                    res.ClientId = compId;
                    res.Category = "Archive";

                    string dirSubfolder = compDir != null ? compDir.ResolveSubfolder(".zip", folderName) : ResolveSubfolder(sourcePath, activeProject);
                    string cleanSub = dirSubfolder;
                    if (cleanSub.StartsWith("Clients\\", StringComparison.OrdinalIgnoreCase) &&
                        localRoot.TrimEnd('\\', '/').EndsWith("Clients", StringComparison.OrdinalIgnoreCase))
                    {
                        cleanSub = cleanSub.Substring("Clients\\".Length);
                    }

                    string dirTargetDir = Path.Combine(localRoot, cleanSub);
                    Directory.CreateDirectory(dirTargetDir);

                    string dateStr = DateTime.Now.ToString("yyyyMMdd");
                    string cleanZipName = string.Format("{0}_PRJ_{1}_{2}.zip", compId, dateStr, folderName.Replace(' ', '_'));
                    string targetZip = Path.Combine(dirTargetDir, cleanZipName);
                    targetZip = AutoRouteWatcher.GetUniqueLocalPath(targetZip);

                    ZipFile.CreateFromDirectory(sourcePath, targetZip, CompressionLevel.Optimal, false);
                    if (move)
                    {
                        try { Directory.Delete(sourcePath, true); } catch { }
                    }

                    res.Ok = true;
                    res.DestinationPath = targetZip;
                    RecordMemory(compId, sourcePath, cleanZipName);
                    return res;
                }

                string ext = Path.GetExtension(sourcePath);
                string oldName = Path.GetFileName(sourcePath);

                // 1. Detect Company via Name (Keywords / Acronyms / Project) -> Fallback: AI Vision / Audio Probe -> Fallback: Temporal Session Memory
                string aiTitle = null;
                var comp = FindCompany(sourcePath, activeProject);
                if (comp == null && !string.IsNullOrEmpty(apiKey))
                {
                    comp = ClassifyWithGemini(sourcePath, apiKey, out aiTitle);
                }
                if (comp == null)
                {
                    comp = FindCompanyWithMemory(sourcePath, activeProject);
                }

                string companyId = comp != null ? comp.Id : (!string.IsNullOrEmpty(activeProject) ? activeProject.Trim().ToUpperInvariant() : "UNKNOWN");
                res.ClientId = companyId;

                // 2. Detect Type & Subfolder
                string subfolder = comp != null ? comp.ResolveSubfolder(ext, oldName) : ResolveSubfolder(sourcePath, activeProject);
                res.Category = FormatCode(ext);

                // Clean redundant "Clients\" prefix if localRoot already ends with "Clients"
                string cleanSubfolder = subfolder;
                if (cleanSubfolder.StartsWith("Clients\\", StringComparison.OrdinalIgnoreCase) &&
                    localRoot.TrimEnd('\\', '/').EndsWith("Clients", StringComparison.OrdinalIgnoreCase))
                {
                    cleanSubfolder = cleanSubfolder.Substring("Clients\\".Length);
                }

                // 3. Clean Standardized Filename
                string cleanName = FormatFileName(oldName, companyId);
                if (!string.IsNullOrEmpty(aiTitle))
                {
                    string dateStr = DateTime.Now.ToString("yyyyMMdd");
                    cleanName = string.Format("{0}_{1}_{2}_{3}{4}", companyId, FormatCode(ext), dateStr, aiTitle.Replace(' ', '_'), ext);
                }

                // 4. Target destination folder
                string targetDir = Path.Combine(localRoot, cleanSubfolder);
                Directory.CreateDirectory(targetDir);

                string targetPath = Path.Combine(targetDir, cleanName);
                targetPath = AutoRouteWatcher.GetUniqueLocalPath(targetPath);

                if (move)
                {
                    File.Move(sourcePath, targetPath);
                }
                else
                {
                    File.Copy(sourcePath, targetPath, false);
                }

                res.Ok = true;
                res.DestinationPath = targetPath;
                RecordMemory(companyId, sourcePath, cleanName);
            }
            catch (Exception ex)
            {
                res.Error = ex.Message;
            }

            return res;
        }

        // ================= ELEVEDEN ASSET & PIPELINE ENGINE =================
        public static string PackageProject(string sourceDir, string targetZip = null)
        {
            if (string.IsNullOrEmpty(sourceDir) || !Directory.Exists(sourceDir))
                throw new DirectoryNotFoundException("Source folder not found: " + sourceDir);

            string folderName = new DirectoryInfo(sourceDir).Name;
            if (string.IsNullOrEmpty(targetZip))
            {
                string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                targetZip = Path.Combine(desktop, folderName + ".zip");
            }
            string dir = Path.GetDirectoryName(targetZip);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            targetZip = AutoRouteWatcher.GetUniqueLocalPath(targetZip);
            ZipFile.CreateFromDirectory(sourceDir, targetZip, CompressionLevel.Optimal, false);
            return targetZip;
        }

        public static string GetAssetRole(string fileName)
        {
            if (string.IsNullOrEmpty(fileName)) return "Supporting File";
            string ext = Path.GetExtension(fileName).ToLowerInvariant();
            string fn = Path.GetFileNameWithoutExtension(fileName).ToLowerInvariant();

            if (fn.Contains("th1") || fn.Contains("th2") || fn.Contains("th3") || fn.Contains("talking head") ||
                fn.Contains("a-roll") || Regex.IsMatch(fn, @"(^|[\s\-_])(v\d{1,2}|th\d{1,2})([\s\-_]|$)"))
            {
                if (IsVideo(ext)) return "A-Roll (Talking Head / Hero)";
            }
            if (fn.Contains("b-roll") || fn.Contains("broll") || fn.Contains("cutaway") || fn.Contains("truck") ||
                fn.Contains("crane") || fn.Contains("lift") || fn.Contains("drive") || fn.Contains("shop") || fn.Contains("footage"))
            {
                if (IsVideo(ext)) return "B-Roll (Cutaway & Action)";
            }
            if (IsVideo(ext))
            {
                if (fn.Contains("final") || fn.Contains("render") || fn.Contains("master") || fn.Contains("export") || fn.Contains("reel") || fn.Contains("vdone"))
                    return "Deliverable (Export Ready)";
                return "Video Footage";
            }
            if (IsAudio(ext))
            {
                if (fn.Contains("vo") || fn.Contains("voice") || fn.Contains("speech") || fn.Contains("audio"))
                    return "Voiceover / Dialogue";
                if (fn.Contains("beat") || fn.Contains("riddim") || fn.Contains("music") || fn.Contains("song") || fn.Contains("track"))
                    return "Music / Beat Track";
                return "Audio Track";
            }
            if (IsImage(ext))
            {
                if (fn.Contains("bg") || fn.Contains("background") || fn.Contains("overlay") || fn.Contains("mask") || fn.Contains("matting") || fn.Contains("greenscreen"))
                    return "Motion Graphic / Overlay";
                if (fn.Contains("logo") || fn.Contains("cover") || fn.Contains("badge") || fn.Contains("brand"))
                    return "Branding Asset";
                return "Visual Asset";
            }
            if (IsProject(ext) || ext == ".aep" || ext == ".prproj" || ext == ".moho") return "Editing Project Timeline";
            if (IsDoc(ext)) return "Creative Brief / Script";
            if (IsArchive(ext)) return "Project Zip Package";
            return "Supporting File";
        }

        public static Dictionary<string, object> GetPipelineOverview(string vaultRoot = null)
        {
            if (string.IsNullOrEmpty(vaultRoot)) vaultRoot = Paths.DefaultVault;
            var companies = LoadCompanies();
            var result = new Dictionary<string, object>();
            var companyList = new List<Dictionary<string, object>>();

            long totalBytes = 0;
            int totalFiles = 0;

            foreach (var c in companies)
            {
                string clientVault = Path.Combine(vaultRoot, c.BaseFolder);
                int fileCount = 0;
                long clientBytes = 0;
                var roleCounts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

                if (Directory.Exists(clientVault))
                {
                    try
                    {
                        var files = Directory.GetFiles(clientVault, "*.*", SearchOption.AllDirectories);
                        fileCount = files.Length;
                        foreach (var f in files)
                        {
                            var fi = new FileInfo(f);
                            clientBytes += fi.Length;
                            string role = GetAssetRole(fi.Name);
                            int cnt;
                            roleCounts.TryGetValue(role, out cnt);
                            roleCounts[role] = cnt + 1;
                        }
                    }
                    catch { }
                }

                totalBytes += clientBytes;
                totalFiles += fileCount;

                companyList.Add(new Dictionary<string, object>
                {
                    { "client_id", c.Id },
                    { "client_name", c.Name },
                    { "base_folder", c.BaseFolder },
                    { "total_assets", fileCount },
                    { "size_formatted", Util.FormatSize(clientBytes) },
                    { "size_bytes", clientBytes },
                    { "roles", roleCounts }
                });
            }

            result["total_clients"] = companies.Count;
            result["total_assets"] = totalFiles;
            result["total_vault_size"] = Util.FormatSize(totalBytes);
            result["total_vault_bytes"] = totalBytes;
            result["clients"] = companyList;
            return result;
        }

        public static Dictionary<string, object> GetHermesStatus(string endpoint = "http://localhost:3000")
        {
            var res = new Dictionary<string, object>();
            res["configured_endpoint"] = endpoint;
            res["server_vps"] = "srv2054668 (147.93.109.117)";
            res["local_gateway"] = "http://localhost:3000";

            bool localOnline = false;
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(endpoint + "/health");
                req.Timeout = 1500;
                using (var resp = (HttpWebResponse)req.GetResponse())
                {
                    localOnline = resp.StatusCode == HttpStatusCode.OK;
                }
            }
            catch { }

            res["local_gateway_online"] = localOnline;
            res["status"] = localOnline ? "Active & Listening" : "Standby (Run 'node scripts/start_hermes_gateway.js' or server systemd)";
            return res;
        }

        public static Dictionary<string, object> ScanObsidianVault(string vaultPath = null)
        {
            if (string.IsNullOrEmpty(vaultPath))
            {
                string desk = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                vaultPath = Path.Combine(desk, @"computer science-20260922T010713Z-1-001\computer science");
            }

            var res = new Dictionary<string, object>();
            res["vault_path"] = vaultPath;
            res["exists"] = Directory.Exists(vaultPath);

            if (!Directory.Exists(vaultPath)) return res;

            var notes = new List<Dictionary<string, object>>();
            try
            {
                var mdFiles = Directory.GetFiles(vaultPath, "*.md", SearchOption.AllDirectories);
                res["total_notes"] = mdFiles.Length;

                foreach (var f in mdFiles.Take(60))
                {
                    var fi = new FileInfo(f);
                    string rel = f.Substring(vaultPath.Length).TrimStart('\\', '/');
                    string category = "General Knowledge";
                    if (rel.IndexOf("COMP2", StringComparison.OrdinalIgnoreCase) >= 0) category = "Computer Science / UWI";
                    else if (rel.IndexOf("ElevEden", StringComparison.OrdinalIgnoreCase) >= 0 || rel.IndexOf("Hermes", StringComparison.OrdinalIgnoreCase) >= 0) category = "ElevEden Autonomous Platform";
                    else if (rel.IndexOf("Math", StringComparison.OrdinalIgnoreCase) >= 0) category = "Mathematics";

                    notes.Add(new Dictionary<string, object>
                    {
                        { "title", Path.GetFileNameWithoutExtension(fi.Name) },
                        { "relative_path", rel },
                        { "category", category },
                        { "size_formatted", Util.FormatSize(fi.Length) },
                        { "last_modified", fi.LastWriteTime.ToString("yyyy-MM-dd HH:mm") }
                    });
                }
                res["notes"] = notes;
            }
            catch (Exception ex)
            {
                res["error"] = ex.Message;
            }

            return res;
        }

        public static Dictionary<string, object> SyncObsidianToGit()
        {
            var res = new Dictionary<string, object>();
            try
            {
                string desk = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                var p = new Process();
                p.StartInfo.FileName = "git.exe";
                p.StartInfo.WorkingDirectory = desk;
                p.StartInfo.UseShellExecute = false;
                p.StartInfo.RedirectStandardOutput = true;
                p.StartInfo.RedirectStandardError = true;
                p.StartInfo.CreateNoWindow = true;

                p.StartInfo.Arguments = "add \"computer science-20260922T010713Z-1-001\" \".gitignore\"";
                p.Start();
                p.WaitForExit(15000);

                p.StartInfo.Arguments = "status --porcelain \"computer science-20260922T010713Z-1-001\"";
                p.Start();
                string statusOut = p.StandardOutput.ReadToEnd();
                p.WaitForExit(5000);

                bool hasChanges = !string.IsNullOrWhiteSpace(statusOut);
                if (hasChanges)
                {
                    string timeStr = DateTime.Now.ToString("yyyy-MM-dd HH:mm");
                    p.StartInfo.Arguments = "commit -m \"docs(obsidian): sync notes and coursework [" + timeStr + "]\"";
                    p.Start();
                    p.WaitForExit(10000);
                }

                p.StartInfo.Arguments = "push origin main";
                p.Start();
                string pushOut = p.StandardOutput.ReadToEnd();
                string pushErr = p.StandardError.ReadToEnd();
                bool pushOk = p.WaitForExit(35000) && p.ExitCode == 0;

                res["ok"] = pushOk;
                res["has_new_changes"] = hasChanges;
                res["message"] = pushOk
                    ? (hasChanges ? "✓ Obsidian notes committed and pushed to Git!" : "✓ Obsidian is already up to date on Git!")
                    : ("Git push notice: " + (string.IsNullOrEmpty(pushErr) ? pushOut : pushErr).Trim());
            }
            catch (Exception ex)
            {
                res["ok"] = false;
                res["error"] = ex.Message;
                res["message"] = "Git error: " + ex.Message;
            }
            return res;
        }
    }
}
