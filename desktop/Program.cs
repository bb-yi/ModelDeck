namespace ModelDeck;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        const string flag = "--ufbx";
        Application.Run(new ViewerWindow(args.FirstOrDefault(arg => arg != flag), args.Contains(flag)));
    }
}
