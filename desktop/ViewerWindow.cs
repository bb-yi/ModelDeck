using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ModelDeck;

sealed class ViewerWindow : Form
{
    const string Host = "modeldeck.example";
    const string AssetHost = "files.modeldeck.example";
    readonly WebView2 view = new() { Dock = DockStyle.Fill, AllowExternalDrop = true };
    static HashSet<string> Models => ModelAssociations.Extensions;
    readonly CancellationTokenSource shutdown = new();
    bool updatingAssociations;
    bool savingMotion;
    static readonly HashSet<string> Resources = new(Models, StringComparer.OrdinalIgnoreCase) { ".bin", ".mtl", ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".avif", ".ktx2", ".dds", ".tga" };
    string? directory;
    string scope = "";
    int openVersion;
    readonly string? initialPath;
    readonly bool directFbx;

    public ViewerWindow(string? initialPath, bool directFbx = false)
    {
        this.initialPath = initialPath;
        this.directFbx = directFbx;
        Text = directFbx ? "ModelDeck · ufbx 实验导入" : "ModelDeck · 模型查看器";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        FormBorderStyle = FormBorderStyle.Sizable;
        ClientSize = new Size(1240, 780);
        MinimumSize = new Size(720, 440);
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(view);
        Shown += async (_, _) => {
            try { await StartAsync(); }
            catch (Exception ex) { MessageBox.Show(this, ex.Message, "ModelDeck 启动失败"); Close(); }
        };
    }

    async Task StartAsync()
    {
        var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ModelDeck", directFbx ? "WebView2-ufbx" : "WebView2");
        var environment = await CoreWebView2Environment.CreateAsync(null, profile);
        await view.EnsureCoreWebView2Async(environment);
        var web = view.CoreWebView2;
        web.Settings.AreDefaultContextMenusEnabled = false;
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.AreBrowserAcceleratorKeysEnabled = false;
        web.Settings.IsZoomControlEnabled = false;
        web.Settings.IsNonClientRegionSupportEnabled = true;
        Resize += (_,_) => { if (web.Source.StartsWith($"https://{Host}/")) Post(new { kind="window", maximized=WindowState==FormWindowState.Maximized }); };
        web.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith($"https://{Host}/", StringComparison.Ordinal);
        web.NewWindowRequested += (_, e) => e.Handled = true;
        web.SetVirtualHostNameToFolderMapping(Host, Path.Combine(AppContext.BaseDirectory, "wwwroot"), CoreWebView2HostResourceAccessKind.DenyCors);
        web.AddWebResourceRequestedFilter($"https://{AssetHost}/assets-model/*", CoreWebView2WebResourceContext.All);
        web.WebResourceRequested += ServeAsset;
        web.WebMessageReceived += async (_, e) => {
            if (new Uri(e.Source).Host != Host) return;
            try {
                var message = e.TryGetWebMessageAsString();
                const string savePrefix = "save-motion:";
                if (message.StartsWith(savePrefix, StringComparison.Ordinal)) {
                    BeginInvoke(new Action(() => SaveMotion(message[savePrefix.Length..])));
                    return;
                }
                switch (message) {
                    case "window:minimize": WindowState=FormWindowState.Minimized; break;
                    case "window:maximize": WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized; break;
                    case "window:close": Close(); break;
                    case "chrome:dark": case "chrome:light":
                        var dark=e.TryGetWebMessageAsString()=="chrome:dark"?1:0;
                        DwmSetWindowAttribute(Handle,20,ref dark,sizeof(int)); break;
                    case "ready": Post(new {kind="window",maximized=WindowState==FormWindowState.Maximized}); if (initialPath != null) await OpenAsync(initialPath); break;
                    case "defaultModels": await SetDefaultModelsAsync(); break;
                    case "file": case "folder":
                        var folderPicker = e.TryGetWebMessageAsString() == "folder";
                        // Return from the WebView2 callback before entering the native dialog message loop.
                        BeginInvoke(new Action(() => PickModel(folderPicker)));
                        break;
                    case "drop": if (e.AdditionalObjects?.OfType<CoreWebView2File>().FirstOrDefault() is { } file) await OpenAsync(file.Path); break;
                }
            } catch (Exception ex) { Post(new { kind = "error", message = ex.Message }); }
        };
        view.Source = new Uri($"https://{Host}/index.html" + (directFbx ? "?fbx=ufbx" : ""));
    }

    [DllImport("user32.dll")]
    static extern bool IsZoomed(IntPtr window);

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    [StructLayout(LayoutKind.Sequential)]
    struct WindowRect { public int Left, Top, Right, Bottom; }

    protected override void WndProc(ref Message message)
    {
        // Keep the OS sizing border and maximize work-area calculation; use the client
        // title region in place of the caption that DefWindowProc would reserve.
        if (message.Msg == 0x0083 && message.WParam != IntPtr.Zero && IsHandleCreated) {
            var proposed = Marshal.PtrToStructure<WindowRect>(message.LParam);
            base.WndProc(ref message);
            var client = Marshal.PtrToStructure<WindowRect>(message.LParam);
            client.Top = proposed.Top + (IsZoomed(Handle) ? Math.Max(0, client.Left-proposed.Left) : Math.Max(1,DeviceDpi/96));
            Marshal.StructureToPtr(client,message.LParam,false);
            message.Result=IntPtr.Zero;
            return;
        }
        base.WndProc(ref message);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        shutdown.Cancel();
        base.OnFormClosed(e);
    }

    async Task SetDefaultModelsAsync()
    {
        if (updatingAssociations) return;
        updatingAssociations = true;
        void Report(string text, bool busy) {
            if (!IsDisposed && !Disposing) Post(new { kind = "associations", text, busy });
        }
        var progress = new Progress<string>(message => Report(message,true));
        string? error = null;
        try { await Task.Run(() => ModelAssociations.Apply(((IProgress<string>)progress).Report,shutdown.Token)); }
        catch (OperationCanceledException) { return; }
        catch (Exception ex) { error = ex.Message; }
        finally { updatingAssociations = false; }
        var pending = ModelAssociations.Remaining();
        Report(pending.Length == 0 ? $"已设为全部 {Models.Count} 种模型的默认应用" :
            $"尚未关联 {string.Join("、", pending)}。{error}", false);
    }

    void Post(object payload) => view.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(payload));

    async void SaveMotion(string request)
    {
        if (IsDisposed || Disposing) return;
        string? id = null;
        bool acquired = false;
        string? temporary = null;
        try {
            using var payload = JsonDocument.Parse(request);
            var data = payload.RootElement;
            id = data.GetProperty("id").GetString();
            if (savingMotion) throw new InvalidOperationException("请先完成当前保存操作");
            savingMotion = acquired = true;
            const string extension = ".modeldeck-motion.json";
            var name = Path.GetFileNameWithoutExtension(data.GetProperty("name").GetString());
            using var dialog = new SaveFileDialog {
                Title = "另存动画编辑稿", Filter = "ModelDeck 动画编辑稿|*" + extension,
                FileName = name + extension, AddExtension = false, OverwritePrompt = true,
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) {
                Post(new { kind = "saved-motion", id, saved = false });
                return;
            }
            var path = dialog.FileName;
            if (!path.EndsWith(extension, StringComparison.OrdinalIgnoreCase))
                throw new IOException("文件名须以 " + extension + " 结尾");
            var text = data.GetProperty("text").GetString() ?? throw new IOException("编辑稿为空");
            temporary = Path.Combine(Path.GetDirectoryName(path)!, ".modeldeck-" + Guid.NewGuid().ToString("N") + ".tmp");
            await File.WriteAllTextAsync(temporary, text, shutdown.Token);
            File.Move(temporary, path, true);
            temporary = null;
            if (!IsDisposed) Post(new { kind = "saved-motion", id, saved = true });
        } catch (Exception ex) {
            if (!IsDisposed) Post(new { kind = "saved-motion", id, message = ex.Message });
        } finally {
            if (acquired) savingMotion = false;
            if (temporary != null) {
                try { File.Delete(temporary); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }

    async void PickModel(bool folder)
    {
        if (IsDisposed || Disposing) return;
        try {
            string path;
            if (folder) {
                using var dialog = new FolderBrowserDialog { InitialDirectory = directory ?? "" };
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                path = dialog.SelectedPath;
            } else {
                using var dialog = new OpenFileDialog { Filter = "3D 模型|" + string.Join(';', Models.Select(x => "*" + x)), InitialDirectory = directory };
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                path = dialog.FileName;
            }
            await OpenAsync(path);
        } catch (Exception ex) { if (!IsDisposed) Post(new { kind = "error", message = ex.Message }); }
    }

    async Task OpenAsync(string input)
    {
        var path = Path.GetFullPath(input);
        bool isFolder = Directory.Exists(path);
        if (!isFolder && (!File.Exists(path) || !Models.Contains(Path.GetExtension(path))))
            throw new IOException("无法打开这个文件：" + Path.GetFileName(path));
        var folder = isFolder ? path : Path.GetDirectoryName(path)!;
        int version = ++openVersion;
        string id = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(folder.ToUpperInvariant())))[..24];
        var files = await Task.Run(() => new DirectoryInfo(folder).EnumerateFiles()
            .Where(f => Models.Contains(f.Extension)).Select(f => new { name = f.Name, size = f.Length, revision = f.LastWriteTimeUtc.Ticks.ToString() }).ToArray());
        if (version != openVersion || IsDisposed) return;
        directory = folder;
        scope = id;
        Post(new { kind = "library", folder, baseUrl = $"https://{AssetHost}/assets-model/{id}/", selected = isFolder ? null : Path.GetFileName(path), files });
    }

    void ServeAsset(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var prefix = $"/assets-model/{scope}/";
        var uri = new Uri(e.Request.Uri);
        try {
            if (directory == null || !uri.AbsolutePath.StartsWith(prefix, StringComparison.Ordinal)) throw new FileNotFoundException();
            var relative = Uri.UnescapeDataString(uri.AbsolutePath[prefix.Length..]);
            var file = Path.GetFullPath(relative, directory);
            if (!file.StartsWith((Path.EndsInDirectorySeparator(directory) ? directory : directory + Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase) || !Resources.Contains(Path.GetExtension(file))) throw new FileNotFoundException();
            var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            string mime = Path.GetExtension(file).ToLowerInvariant() switch { ".png" => "image/png", ".jpg" or ".jpeg" => "image/jpeg", ".webp" => "image/webp", ".gltf" => "model/gltf+json", ".glb" => "model/gltf-binary", _ => "application/octet-stream" };
            e.Response = view.CoreWebView2.Environment.CreateWebResourceResponse(stream, 200, "OK", $"Access-Control-Allow-Origin: https://modeldeck.example\r\nContent-Type: {mime}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
        } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) {
            e.Response = view.CoreWebView2.Environment.CreateWebResourceResponse(null, 404, "Not Found", "Access-Control-Allow-Origin: https://modeldeck.example\r\nContent-Type: text/plain");
        }
    }
}
