using System;

namespace YdenRestore
{
    public static class CliProgram
    {
        public static int Main(string[] args)
        {
            if (args == null || args.Length == 0)
            {
                args = new[] { "--agent-status" };
            }
            return AgentApi.Execute(args);
        }
    }
}
