namespace ModelDeck;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        const string legacyFlag = "--assimp";
        const string fastFlag = "--ufbx";
        Application.Run(new ViewerWindow(
            args.FirstOrDefault(arg => arg != legacyFlag && arg != fastFlag),
            !args.Contains(legacyFlag)));
    }
}
