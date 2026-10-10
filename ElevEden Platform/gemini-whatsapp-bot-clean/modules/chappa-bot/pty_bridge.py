#!/usr/bin/env python3
import os
import pty
import sys
import select
import struct
import fcntl
import termios
import re
import signal

def main():
    target_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~')
    initial_cols = int(sys.argv[2]) if len(sys.argv) > 2 else 100
    initial_rows = int(sys.argv[3]) if len(sys.argv) > 3 else 30

    master_fd, slave_fd = pty.openpty()

    # Set initial window size
    fcntl.ioctl(master_fd, termios.TIOCSWINSZ, struct.pack("HHHH", initial_rows, initial_cols, 0, 0))

    pid = os.fork()
    if pid == 0:
        # Child: setup terminal and exec bash
        os.close(master_fd)
        os.login_tty(slave_fd)
        
        # Set environment
        os.environ['TERM'] = 'xterm-256color'
        os.environ['COLORTERM'] = 'truecolor'
        os.environ['SHELL'] = '/bin/bash'
        
        try:
            if target_dir:
                os.chdir(target_dir)
        except Exception:
            pass

        # Execute bash login interactive shell
        os.execvp('/bin/bash', ['bash', '--login', '-i'])
        sys.exit(0)

    # Parent: I/O bridge
    os.close(slave_fd)

    RESIZE_PATTERN = re.compile(b'\\x00RESIZE:(\\d+):(\\d+)\\x00')
    stdin_fd = sys.stdin.fileno()

    try:
        while True:
            rlist, _, _ = select.select([stdin_fd, master_fd], [], [])
            
            # Stdin -> PTY
            if stdin_fd in rlist:
                try:
                    data = os.read(stdin_fd, 8192)
                    if not data:
                        break
                    
                    # Intercept window resize command
                    match = RESIZE_PATTERN.search(data)
                    if match:
                        cols = int(match.group(1))
                        rows = int(match.group(2))
                        try:
                            fcntl.ioctl(master_fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
                        except Exception:
                            pass
                        data = RESIZE_PATTERN.sub(b'', data)

                    if data:
                        os.write(master_fd, data)
                except Exception:
                    break

            # PTY -> Stdout
            if master_fd in rlist:
                try:
                    out_data = os.read(master_fd, 8192)
                    if not out_data:
                        break
                    sys.stdout.buffer.write(out_data)
                    sys.stdout.buffer.flush()
                except Exception:
                    break

    finally:
        try:
            os.kill(pid, signal.SIGTERM)
        except Exception:
            pass
        try:
            os.close(master_fd)
        except Exception:
            pass

if __name__ == '__main__':
    main()
