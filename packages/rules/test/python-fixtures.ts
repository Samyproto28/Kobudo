import type { DiffInput } from "../src/index.js";

export const pythonPositiveDiff: DiffInput = {
  files: [
    {
      path: "scripts/deploy.py",
      addedLines: [
        { line: 2, text: "import os, subprocess" },
        { line: 3, text: "from pathlib import Path" },
        { line: 4, text: "command = build_command()" },
        { line: 5, text: "os.system(command)" },
        { line: 6, text: "subprocess.run(cmd, shell=True)" },
        { line: 9, text: "result = eval(expression)" },
        { line: 10, text: "exec(payload)" },
        { line: 11, text: 'compiled = compile(source, "<string>", "exec")' },
      ],
    },
    {
      path: "scripts/multiline.py",
      addedLines: [
        { line: 1, text: 'subprocess.run("ls " + target,' },
        { line: 2, text: "    shell=True," },
        { line: 3, text: ")" },
        { line: 5, text: "os.popen(" },
        { line: 6, text: '    f"ls {directory}"' },
        { line: 7, text: ")" },
      ],
    },
  ],
};

export const pythonNegativeDiff: DiffInput = {
  files: [
    {
      path: "scripts/safe.py",
      addedLines: [
        { line: 1, text: "import os, re, subprocess" },
        { line: 2, text: 'pattern = re.compile("^[a-z]+$")' },
        { line: 3, text: "model.eval()" },
        { line: 4, text: "loader.exec(record)" },
        { line: 5, text: 'os.system("ls -la")' },
        { line: 6, text: 'os.popen("echo ok")' },
        { line: 7, text: 'subprocess.run(["ls", "-l"], shell=False)' },
        { line: 8, text: 'subprocess.run("echo ok", shell=True)' },
        { line: 9, text: "subprocess.run(command)" },
        { line: 10, text: 'text = "eval(userInput)"' },
        { line: 11, text: "# os.system(command)" },
        { line: 12, text: "def eval(value):" },
        { line: 13, text: '    """exec(payload) and compile(source) inside a docstring' },
        { line: 14, text: "    os.system(command) inside a docstring" },
        { line: 15, text: '    """' },
        { line: 16, text: '    return "compile(source)"' },
      ],
    },
  ],
};
