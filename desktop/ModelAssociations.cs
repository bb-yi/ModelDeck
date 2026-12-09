using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Automation;
using Microsoft.Win32;

namespace ModelDeck;

static class ModelAssociations
{
    const string ProgId = "ModelDeck.Model";
    const string Capabilities = @"Software\ModelDeck\Capabilities";
    const string Name = "ModelDeck";
    public static readonly HashSet<string> Extensions = new(StringComparer.OrdinalIgnoreCase) { ".fbx", ".glb", ".gltf", ".obj", ".stl", ".ply" };

    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
    static extern int AssocQueryString(uint flags, uint kind, string association, string verb, StringBuilder? value, ref uint length);
    [DllImport("shell32.dll")]
    static extern void SHChangeNotify(uint change, uint flags, IntPtr item1, IntPtr item2);

    static string Executable => Path.ChangeExtension(typeof(ModelAssociations).Assembly.Location, ".exe");

    static bool IsDefault(string ext)
    {
        uint length = 0;
        AssocQueryString(0, 2, ext, "open", null, ref length);
        if (length == 0) return false;
        var value = new StringBuilder((int)length);
        return AssocQueryString(0, 2, ext, "open", value, ref length) == 0 &&
            string.Equals(value.ToString(), Executable, StringComparison.OrdinalIgnoreCase);
    }

    public static string[] Remaining() => Extensions.Where(ext => !IsDefault(ext)).ToArray();

    static void Register()
    {
        var exe = Executable;
        var command = $"\"{exe}\" \"%1\"";
        var icon = $"\"{exe}\",0";
        static void Set(string path, string name, string value) {
            using var key = Registry.CurrentUser.CreateSubKey(path);
            key.SetValue(name, value, RegistryValueKind.String);
        }
        var cls = @"Software\Classes\" + ProgId;
        var app = @"Software\Classes\Applications\" + Path.GetFileName(exe);
        Set(cls, "", "ModelDeck 3D 模型");
        Set(cls + @"\Application", "ApplicationName", Name);
        Set(cls + @"\Application", "ApplicationIcon", icon);
        Set(cls + @"\DefaultIcon", "", icon);
        Set(cls + @"\shell\open\command", "", command);
        Set(app, "FriendlyAppName", Name);
        Set(app + @"\shell\open\command", "", command);
        Set(Capabilities, "ApplicationName", Name);
        Set(Capabilities, "ApplicationDescription", "本地 3D 模型查看器");
        Set(Capabilities, "ApplicationIcon", icon);
        foreach (var ext in Extensions) {
            Set(Capabilities + @"\FileAssociations", ext, ProgId);
            Set(app + @"\SupportedTypes", ext, "");
            using var choices = Registry.CurrentUser.CreateSubKey($@"Software\Classes\{ext}\OpenWithProgids");
            choices.SetValue(ProgId, Array.Empty<byte>(), RegistryValueKind.None);
        }
        Set(@"Software\RegisteredApplications", Name, Capabilities);
        SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
    }

    public static void Apply(Action<string> progress, CancellationToken cancel)
    {
        Register();
        var pending = Remaining();
        if (pending.Length == 0) return;
        Process.Start(new ProcessStartInfo("ms-settings:defaultapps?registeredAppUser=ModelDeck") { UseShellExecute = true });
        foreach (var ext in pending) {
            cancel.ThrowIfCancellationRequested();
            if (IsDefault(ext)) continue;
            progress("正在设置 " + ext);
            ChooseInSettings(ext, cancel);
        }
    }

    static Condition Property(AutomationProperty property, object value) => new PropertyCondition(property, value);
    static readonly Condition Button = Property(AutomationElement.ControlTypeProperty, ControlType.Button);
    static void Invoke(AutomationElement element) => ((InvokePattern)element.GetCurrentPattern(InvokePattern.Pattern)).Invoke();

    static AutomationElement? Settings()
    {
        var frames = AutomationElement.RootElement.FindAll(TreeScope.Children, Property(AutomationElement.ClassNameProperty, "ApplicationFrameWindow"));
        foreach (AutomationElement frame in frames) {
            if (frame.FindFirst(TreeScope.Descendants, Property(AutomationElement.AutomationIdProperty, "SettingsLabel")) != null) return frame;
        }
        return null;
    }

    static AutomationElement? Picker(string ext)
    {
        // WinUI's Open With window can expose only a title bar from its root. Its focused
        // input island exposes the actual grouped list and the confirmation button.
        var element = AutomationElement.FocusedElement;
        if (element == null) return null;
        using var process = Process.GetProcessById(element.Current.ProcessId);
        if (!process.ProcessName.Equals("OpenWith", StringComparison.OrdinalIgnoreCase)) return null;
        for (int i=0; element != null && i<16; i++, element=TreeWalker.RawViewWalker.GetParent(element)) {
            if (element.Current.ProcessId != process.Id) return null;
            if (element.Current.ClassName == "NamedContainerAutomationPeer" && element.Current.Name.Contains(ext, StringComparison.OrdinalIgnoreCase)) return element;
        }
        return null;
    }

    internal static void ChooseInSettings(string ext, CancellationToken cancel)
    {
        var clock = Stopwatch.StartNew();
        bool enteredApp = false, opened = false, confirmed = false;
        while (clock.Elapsed < TimeSpan.FromSeconds(20)) {
            cancel.ThrowIfCancellationRequested();
            try {
                if (confirmed && IsDefault(ext)) return;
                if (!opened && Settings() is { } settings) {
                    var prefix = "SystemSettings_DefaultApps_App_User_ModelDeck";
                    var row = settings.FindFirst(TreeScope.Descendants, new OrCondition(
                        Property(AutomationElement.AutomationIdProperty, prefix + ext + "DefaultAssociation_ButtonEntityItem"),
                        Property(AutomationElement.AutomationIdProperty, prefix + ext + "ChooseDefault_ButtonEntityItem")));
                    if (row?.FindFirst(TreeScope.Descendants, Button) is { } change) { Invoke(change); opened = true; }
                    else if (!enteredApp) {
                        var app = settings.FindFirst(TreeScope.Descendants, Property(AutomationElement.AutomationIdProperty, prefix + "_ButtonEntityItem"));
                        if (app?.FindFirst(TreeScope.Descendants, Button) is { } show) { Invoke(show); enteredApp = true; }
                    }
                } else if (!confirmed && Picker(ext) is { } picker) {
                    var items = picker.FindAll(TreeScope.Descendants, Property(AutomationElement.ControlTypeProperty, ControlType.ListItem));
                    foreach (AutomationElement item in items) {
                        var label = item.Current.Name.Split(new[]{',','，'},2)[0].Trim();
                        if (label != Name && label != "ModelDeck.exe") continue;
                        if (item.TryGetCurrentPattern(SelectionItemPattern.Pattern, out var select)) ((SelectionItemPattern)select).Select();
                        else Invoke(item);
                        var accept = picker.FindAll(TreeScope.Descendants,Button).Cast<AutomationElement>().FirstOrDefault(b =>
                            b.Current.IsEnabled && b.Current.Name is "设置默认值" or "设为默认值" or "Set default" or "Set Default");
                        if (accept != null) { Invoke(accept); confirmed = true; }
                        break;
                    }
                }
            } catch (ElementNotAvailableException) { /* Settings rebuilds controls as the page changes. */ }
            catch (ArgumentException) when (opened) { /* The picker process exited between focus and inspection. */ }
            Thread.Sleep(160);
        }
        if (!IsDefault(ext)) throw new InvalidOperationException("Windows 尚未确认 " + ext + " 的默认应用");
    }
}
