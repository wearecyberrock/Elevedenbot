---
type: cheat-sheet
course: COMP2130 / COMP2190
topic: Systems Programming Command Line Master Sheet
tags:
  - systems-programming
  - linux
  - ubuntu
  - windows-cmd
  - powershell
  - gcc
  - gdb
  - c-programming
  - java
  - python
created: 2026-09-20
---

# COMP2130 — Systems Programming Command-Line Master Sheet

> [!TIP]
> **Why this sheet exists**: In Systems Programming (COMP2130) and Net-Centric Computing (COMP2190), you write code in **C, Java, and Python** across **Ubuntu (Linux)** and **Windows (CMD / PowerShell)**. This sheet gives you the exact commands for compiling, debugging memory leaks, and managing files/processes.

---

## 1. C Programming & GCC Compilation (The Core of COMP2130)

### Basic Compiling & Running
| Action | Ubuntu / Linux (Bash) | Windows (CMD / PowerShell) |
|---|---|---|
| **Compile Single File** | `gcc -Wall -Wextra -g -o program main.c` | `gcc -Wall -Wextra -g -o program.exe main.c` |
| **Run Executable** | `./program` | `.\program.exe` |
| **Pass Arguments** | `./program arg1 arg2 10` | `.\program.exe arg1 arg2 10` |
| **Compile Multiple Files** | `gcc -Wall -Wextra -g -o app main.c utils.c` | `gcc -Wall -Wextra -g -o app.exe main.c utils.c` |
| **Compile with Math Library** | `gcc -o calc calc.c -lm` | `gcc -o calc.exe calc.c` *(Windows links math automatically)* |

### Crucial GCC Flags (Save Your Grade on Lab Tests)
* **`-Wall -Wextra`**: Enables all warning checks. Catches uninitialized variables, format string mistakes, and missing return values *before* you run the program.
* **`-g`**: Generates debug symbols. **Required** if you want GDB to show actual variable names and line numbers instead of cryptic memory addresses.
* **`-O2`**: Optimization level 2. Use for performance benchmarks, but omit when debugging with GDB.
* **`-fsanitize=address` (AddressSanitizer)**: 
  > [!IMPORTANT]
  > **The Ultimate Memory Leak / Segfault Detector**:
  > ```bash
  > gcc -fsanitize=address -g -o test main.c
  > ./test
  > ```
  > If your C program reads out of bounds, frees memory twice, or leaks heap allocations, AddressSanitizer prints the exact file name and line number instantly!

---

## 2. GDB (The GNU Debugger) Cheat Sheet

When your C code says `Segmentation fault (core dumped)`, don't guess with `printf`. Use GDB:

```bash
# 1. Compile with -g debug flags
gcc -g -o myprog main.c

# 2. Start GDB
gdb ./myprog
```

### Essential GDB Commands
| Command | Shorthand | What It Does |
|---|---|---|
| `run` | `r` | Starts the program. To pass args: `r input.txt 50` |
| `break main` | `b main` | Pauses execution at the beginning of `main()` |
| `break 28` | `b 28` | Sets a breakpoint at line 28 |
| `next` | `n` | Executes the next line of code (**steps over** function calls) |
| `step` | `s` | Executes the next line (**steps into** the function) |
| `continue` | `c` | Resumes execution until the next breakpoint or crash |
| `print x` | `p x` | Prints the current value of variable `x` |
| `print *ptr` | `p *ptr` | Dereferences and prints the value that `ptr` points to |
| `print array[0]@5` | `p array[0]@5` | Prints the first 5 elements of an array |
| `backtrace` | `bt` | **THE MOST IMPORTANT COMMAND**: Prints the call stack right where the segfault happened! |
| `quit` | `q` | Exits GDB |

---

## 3. Java & Python Quick Reference

### Java (Compilation & Execution)
| Action | Ubuntu / Linux | Windows (PowerShell / CMD) |
|---|---|---|
| **Compile File** | `javac Main.java` | `javac Main.java` |
| **Run Class** | `java Main` | `java Main` |
| **Compile to `bin/` Directory** | `javac -d bin src/*.java` | `javac -d bin src\*.java` |
| **Run from `bin/` Directory** | `java -cp bin Main` | `java -cp bin Main` |
| **Debug Java (JDB)** | `jdb Main` | `jdb Main` |

### Python (Execution & Virtual Environments)
| Action | Ubuntu / Linux | Windows (PowerShell / CMD) |
|---|---|---|
| **Run Script** | `python3 script.py` | `python script.py` |
| **Create Virtual Env** | `python3 -m venv venv` | `python -m venv venv` |
| **Activate Virtual Env** | `source venv/bin/activate` | `.\venv\Scripts\Activate.ps1` *(PowerShell)* |
| **Install Requirements** | `pip install -r requirements.txt` | `pip install -r requirements.txt` |
| **Built-in Debugger** | `python3 -m pdb script.py` | `python -m pdb script.py` |

---

## 4. Automation with Makefiles

Instead of typing long `gcc` commands repeatedly, create a file named `Makefile` in your project folder:

```makefile
# Compiler and flags
CC = gcc
CFLAGS = -Wall -Wextra -g -fsanitize=address

# Target executable name
TARGET = program

# Source files and object files
SRCS = main.c utils.c
OBJS = $(SRCS:.c=.o)

# Default rule
all: $(TARGET)

$(TARGET): $(OBJS)
	$(CC) $(CFLAGS) -o $(TARGET) $(OBJS)

%.o: %.c
	$(CC) $(CFLAGS) -c $< -o $@

# Clean rule (removes binaries and object files)
clean:
	rm -f $(OBJS) $(TARGET)
```

* **Build**: Type `make` in terminal.
* **Clean**: Type `make clean`.

---

## 5. Linux (Ubuntu) vs Windows Command Rosetta Stone

| Action | Ubuntu / Linux (Bash) | Windows CMD | Windows PowerShell |
|---|---|---|---|
| **Current Directory** | `pwd` | `cd` | `pwd` or `Get-Location` |
| **List Files** | `ls -la` | `dir /a` | `ls` or `Get-ChildItem` |
| **Change Directory** | `cd folder/path` | `cd folder\path` | `cd folder\path` |
| **Make Directory** | `mkdir -p a/b/c` | `mkdir a\b\c` | `mkdir a/b/c` |
| **Remove File** | `rm file.txt` | `del file.txt` | `rm file.txt` |
| **Remove Directory** | `rm -rf folder/` | `rmdir /s /q folder` | `rm -r -Force folder` |
| **Copy File** | `cp src.c dest.c` | `copy src.c dest.c` | `cp src.c dest.c` |
| **Move / Rename** | `mv old.c new.c` | `move old.c new.c` | `mv old.c new.c` |
| **View File Content** | `cat file.txt` | `type file.txt` | `cat file.txt` |
| **Search in Files** | `grep -rn "main" .` | `findstr /s "main" *.*` | `Select-String "main" *.c` |
| **Find Files** | `find . -name "*.c"` | `dir /s /b *.c` | `Get-ChildItem -Filter *.c -Recurse` |

---

## 6. Linux Permissions & Process Management

### File Permissions (`chmod`)
Linux permissions have 3 numbers: **User**, **Group**, **Others**.
* `4` = Read (`r`)
* `2` = Write (`w`)
* `1` = Execute (`x`)

```bash
chmod +x run.sh       # Make a script executable
chmod 755 program     # rwx for user, rx for group and others
chmod 644 file.txt    # rw- for user, r-- for group and others
```

### Pipes & Redirection (Essential for Systems & Networks)
* **Redirect Output to File (overwrite)**: `ls > output.txt`
* **Append Output to File**: `echo "new line" >> output.txt`
* **Redirect File to Input**: `./program < input.txt`
* **Redirect Standard Error**: `./program 2> errors.txt`
* **Redirect Both Stdout & Stderr**: `./program > output.txt 2>&1`
* **Pipe Output of A to Input of B**: `ps aux | grep gcc`

### Process Control
* **View running processes**: `ps aux` or `top` (or `htop`)
* **Find a specific process ID (PID)**: `pgrep -l myprog`
* **Kill a process**: `kill <PID>`
* **Force-kill stuck process**: `kill -9 <PID>`
* **Stop running program in terminal**: Press <kbd>Ctrl</kbd> + <kbd>C</kbd>
* **Send program to background**: Press <kbd>Ctrl</kbd> + <kbd>Z</kbd>, then type `bg`
* **Bring background job to foreground**: `fg`
