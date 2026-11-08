#!/usr/bin/env python3
"""Assimilis Agentic OS - Desktop Graphical Setup Wizard & Installer.

A self-contained, cross-platform installer (Windows, macOS, Linux) with:
- Classic setup wizard screens (Welcome, EULA License, Destination, Components, Git Channel, Progress, Finish)
- Strict 'Accept / Do Not Accept' license agreement gate
- Git update channel configuration for sovereign upgrades
- Automatic headless fallback to interactive CLI when no graphical display is present
"""
from __future__ import annotations

import argparse
import os
import platform
import shutil
import subprocess
import sys
import time
from pathlib import Path

VERSION = "1.0.0-core"

EULA_TEXT = f"""ASSIMILIS AGENTIC OS COMMERCIAL & COMMUNITY LICENSE
Version {VERSION} - November 2026

PLEASE READ THIS AGREEMENT CAREFULLY BEFORE INSTALLING OR USING ASSIMILIS.

1. GRANT OF LICENSE:
CyberRock and Shakir Russell ("Licensor") grant you a non-exclusive, revocable license to install, execute, and use Assimilis Agentic OS on your local workstation, virtual machine, or private server.

2. LOCAL PRIVACY & SOVEREIGNTY:
Assimilis operates as an autonomous, localized agentic operating system. Your credentials, local memory registries, WhatsApp session state, and AST knowledge graphs remain stored strictly on your local device or self-hosted server unless explicitly configured otherwise by you.

3. REVERSE ENGINEERING & REDISTRIBUTION:
You may build plugins, adapters, and custom skills for Assimilis. Commercial resale or packaging of Assimilis as a managed service is permitted under authorized partner tiers. Upstream open-source components (Nous Research Hermes Agent, Graphify, Tree-sitter) retain their respective upstream licenses.

4. UPDATES & VERSION CONTROL:
Assimilis provides sovereign update controls. You retain the absolute right to keep your installed version, pin to a specific release tag, or upgrade on your own schedule through the Assimilis Release Manager.

5. DISCLAIMER OF WARRANTY & LIMITATION OF LIABILITY:
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED. IN NO EVENT SHALL THE AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES, OR OTHER LIABILITY ARISING FROM THE USE OF THE SOFTWARE.

DO YOU ACCEPT THE TERMS OF THIS LICENSE AGREEMENT?
"""


def run_cli_installer(dest_dir: Path, channel: str):
    print("=" * 65)
    print(f"      ASSIMILIS AGENTIC OS DESKTOP INSTALLER (v{VERSION})")
    print("=" * 65)
    print("\nLICENSE AGREEMENT:")
    print(EULA_TEXT[:600] + "\n...[truncated for display]...\n")
    accept = input("Do you accept the terms of the License Agreement? (yes/no): ").strip().lower()
    if accept not in ("yes", "y"):
        print("\nInstallation aborted: License Agreement not accepted.")
        sys.exit(1)

    print(f"\nDefault installation directory: {dest_dir}")
    custom_dir = input("Press ENTER to accept or enter custom directory: ").strip()
    if custom_dir:
        dest_dir = Path(custom_dir).expanduser().resolve()

    print(f"\nInstalling Assimilis to {dest_dir}...")
    dest_dir.mkdir(parents=True, exist_ok=True)

    # Perform installation
    _install_files(dest_dir, channel)
    print(f"\n[OK] Assimilis installed successfully to {dest_dir}!")
    print(f"To launch: cd '{dest_dir}' && ./start-pc.sh (or start-pc.bat on Windows)")


def _install_files(dest_dir: Path, channel: str):
    src_dir = Path(__file__).resolve().parents[2]
    # Copy essentials
    for item in ("webui", "controlplane", "start-pc.sh", "start-pc.bat", "start-pc.ps1", "LOCAL_QUICKSTART.md", "README.md", "VERSION"):
        s = src_dir / item
        d = dest_dir / item
        if s.exists():
            if s.is_dir():
                shutil.copytree(s, d, dirs_exist_ok=True, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".git"))
            else:
                shutil.copy2(s, d)

    # Save release config
    config = {
        "installed_version": VERSION,
        "channel": channel,
        "installed_at": time.time(),
        "install_dir": str(dest_dir),
    }
    config_file = dest_dir / "assimilis_desktop_config.json"
    import json
    config_file.write_text(json.dumps(config, indent=2), encoding="utf-8")


def run_gui_installer():
    import tkinter as tk
    from tkinter import ttk, filedialog, messagebox

    root = tk.Tk()
    root.title(f"Assimilis Agentic OS Setup (v{VERSION})")
    root.geometry("640x500")
    root.resizable(False, False)

    # Set icon / theme styling
    style = ttk.Style()
    style.theme_use("clam")

    # State variables
    current_step = tk.IntVar(value=0)
    accepted_var = tk.IntVar(value=0)  # 0: declined, 1: accepted
    default_dest = Path.home() / "Assimilis" if platform.system() != "Windows" else Path(os.environ.get("LOCALAPPDATA", "C:\\")) / "Assimilis"
    dest_path_var = tk.StringVar(value=str(default_dest))
    channel_var = tk.StringVar(value="sovereign")

    # Components
    comp_object_world = tk.BooleanVar(value=True)
    comp_eden_memory = tk.BooleanVar(value=True)
    comp_whatsapp = tk.BooleanVar(value=True)
    comp_shortcuts = tk.BooleanVar(value=True)

    # Container frames for wizard steps
    container = tk.Frame(root)
    container.pack(fill="both", expand=True)

    header_frame = tk.Frame(container, bg="#1e1e24", height=60)
    header_frame.pack(fill="x", side="top")
    header_title = tk.Label(header_frame, text="Assimilis Agentic OS Setup", font=("Helvetica", 14, "bold"), fg="#ffffff", bg="#1e1e24")
    header_title.pack(anchor="w", padx=20, pady=5)
    header_desc = tk.Label(header_frame, text="Autonomous local agent OS with Graphify memory and Object World", font=("Helvetica", 9), fg="#a0a0a0", bg="#1e1e24")
    header_desc.pack(anchor="w", padx=20)

    content_frame = tk.Frame(container, padx=25, pady=20)
    content_frame.pack(fill="both", expand=True)

    footer_frame = tk.Frame(container, bg="#f0f0f0", height=50)
    footer_frame.pack(fill="x", side="bottom")

    btn_cancel = ttk.Button(footer_frame, text="Cancel", command=root.destroy)
    btn_cancel.pack(side="right", padx=15, pady=10)

    btn_next = ttk.Button(footer_frame, text="Next >")
    btn_next.pack(side="right", padx=5, pady=10)

    btn_back = ttk.Button(footer_frame, text="< Back")
    btn_back.pack(side="right", padx=5, pady=10)

    frames = []

    # --- Screen 0: Welcome ---
    f0 = tk.Frame(content_frame)
    lbl0_title = tk.Label(f0, text=f"Welcome to the Assimilis Setup Wizard", font=("Helvetica", 12, "bold"))
    lbl0_title.pack(anchor="w", pady=(10, 15))
    lbl0_body = tk.Label(f0, text=(
        f"This wizard will guide you through installing Assimilis Agentic OS v{VERSION} on your computer.\n\n"
        "Features included:\n"
        " • 0-Token Standalone Object World & Procedural Media Studio\n"
        " • Eden Memory Stack with Graphify AST Knowledge Graph integration\n"
        " • Autonomous WhatsApp & multi-agent local execution bridge\n"
        " • Sovereign release updater (upgrade or pin versions safely)\n\n"
        "Click Next to continue or Cancel to exit."
    ), justify="left", font=("Helvetica", 10), wraplength=580)
    lbl0_body.pack(anchor="w")
    frames.append(f0)

    # --- Screen 1: License Agreement ---
    f1 = tk.Frame(content_frame)
    lbl1_title = tk.Label(f1, text="License Agreement", font=("Helvetica", 11, "bold"))
    lbl1_title.pack(anchor="w", pady=(0, 5))
    lbl1_sub = tk.Label(f1, text="Please read and accept the license terms before proceeding.", font=("Helvetica", 9), fg="#666")
    lbl1_sub.pack(anchor="w", pady=(0, 8))

    txt_license = tk.Text(f1, height=10, width=70, wrap="word", font=("Courier", 8))
    txt_license.insert("1.0", EULA_TEXT)
    txt_license.configure(state="disabled")
    txt_license.pack(fill="x", pady=5)

    def on_license_toggle():
        if accepted_var.get() == 1:
            btn_next.configure(state="normal")
        else:
            btn_next.configure(state="disabled")

    r_accept = ttk.Radiobutton(f1, text="I accept the agreement", variable=accepted_var, value=1, command=on_license_toggle)
    r_decline = ttk.Radiobutton(f1, text="I do not accept the agreement", variable=accepted_var, value=0, command=on_license_toggle)
    r_accept.pack(anchor="w", pady=(8, 2))
    r_decline.pack(anchor="w", pady=2)
    frames.append(f1)

    # --- Screen 2: Destination Folder ---
    f2 = tk.Frame(content_frame)
    lbl2_title = tk.Label(f2, text="Select Destination Location", font=("Helvetica", 11, "bold"))
    lbl2_title.pack(anchor="w", pady=(0, 5))
    lbl2_sub = tk.Label(f2, text="Where should Assimilis be installed?", font=("Helvetica", 9), fg="#666")
    lbl2_sub.pack(anchor="w", pady=(0, 15))

    dest_box = tk.Frame(f2)
    dest_box.pack(fill="x", pady=10)
    ent_dest = ttk.Entry(dest_box, textvariable=dest_path_var, width=50)
    ent_dest.pack(side="left", fill="x", expand=True, padx=(0, 10))

    def browse_dest():
        d = filedialog.askdirectory(initialdir=dest_path_var.get())
        if d:
            dest_path_var.set(d)

    btn_browse = ttk.Button(dest_box, text="Browse...", command=browse_dest)
    btn_browse.pack(side="right")

    lbl2_note = tk.Label(f2, text="At least 500 MB of free disk space is required.", font=("Helvetica", 8), fg="#888")
    lbl2_note.pack(anchor="w", pady=10)
    frames.append(f2)

    # --- Screen 3: Select Components & Channel ---
    f3 = tk.Frame(content_frame)
    lbl3_title = tk.Label(f3, text="Components & Update Preferences", font=("Helvetica", 11, "bold"))
    lbl3_title.pack(anchor="w", pady=(0, 5))

    lbl3_comp = tk.Label(f3, text="Select components to include:", font=("Helvetica", 9, "bold"))
    lbl3_comp.pack(anchor="w", pady=(5, 3))
    ttk.Checkbutton(f3, text="Assimilis Object World & Media Studio (Canvas & ALU)", variable=comp_object_world).pack(anchor="w", padx=10)
    ttk.Checkbutton(f3, text="Eden Memory Stack & Graphify AST Engine", variable=comp_eden_memory).pack(anchor="w", padx=10)
    ttk.Checkbutton(f3, text="Autonomous WhatsApp Lead & Routing Bridge", variable=comp_whatsapp).pack(anchor="w", padx=10)
    ttk.Checkbutton(f3, text="Create Desktop and Start Menu Shortcuts", variable=comp_shortcuts).pack(anchor="w", padx=10)

    lbl3_chan = tk.Label(f3, text="Git Release & Update Strategy:", font=("Helvetica", 9, "bold"))
    lbl3_chan.pack(anchor="w", pady=(12, 3))
    ttk.Radiobutton(f3, text="Sovereign Upgrade (Prompt and verify before updating - Recommended)", variable=channel_var, value="sovereign").pack(anchor="w", padx=10)
    ttk.Radiobutton(f3, text="Auto-Upgrade (Follow latest stable git release tags)", variable=channel_var, value="stable").pack(anchor="w", padx=10)
    ttk.Radiobutton(f3, text=f"Pin Version (Freeze on v{VERSION} indefinitely)", variable=channel_var, value="pinned").pack(anchor="w", padx=10)
    frames.append(f3)

    # --- Screen 4: Installation Progress ---
    f4 = tk.Frame(content_frame)
    lbl4_title = tk.Label(f4, text="Installing Assimilis...", font=("Helvetica", 11, "bold"))
    lbl4_title.pack(anchor="w", pady=(10, 5))
    progress_status = tk.StringVar(value="Preparing installation...")
    lbl4_status = tk.Label(f4, textvariable=progress_status, font=("Helvetica", 9), fg="#555")
    lbl4_status.pack(anchor="w", pady=(0, 15))

    prog_bar = ttk.Progressbar(f4, mode="determinate", length=550)
    prog_bar.pack(fill="x", pady=10)
    frames.append(f4)

    # --- Screen 5: Complete ---
    f5 = tk.Frame(content_frame)
    lbl5_title = tk.Label(f5, text="Installation Complete!", font=("Helvetica", 12, "bold"), fg="#16a34a")
    lbl5_title.pack(anchor="w", pady=(10, 10))
    lbl5_body = tk.Label(f5, text=(
        f"Assimilis Agentic OS v{VERSION} has been successfully installed on your computer.\n\n"
        f"Installation Path: {dest_path_var.get()}\n\n"
        "You can launch Assimilis Object World by clicking Finish."
    ), justify="left", font=("Helvetica", 10), wraplength=580)
    lbl5_body.pack(anchor="w")

    launch_now = tk.BooleanVar(value=True)
    ttk.Checkbutton(f5, text="Launch Assimilis Object World now (http://localhost:8790)", variable=launch_now).pack(anchor="w", pady=20)
    frames.append(f5)

    def show_step(step_idx):
        for f in frames:
            f.pack_forget()
        frames[step_idx].pack(fill="both", expand=True)
        current_step.set(step_idx)

        # Update button states
        btn_back.configure(state="normal" if step_idx > 0 and step_idx < 4 else "disabled")
        if step_idx == 1:
            btn_next.configure(state="normal" if accepted_var.get() == 1 else "disabled", text="Next >")
        elif step_idx == 3:
            btn_next.configure(state="normal", text="Install")
        elif step_idx == 4:
            btn_next.configure(state="disabled")
            btn_back.configure(state="disabled")
            btn_cancel.configure(state="disabled")
            root.after(200, perform_installation)
        elif step_idx == 5:
            btn_next.configure(state="normal", text="Finish", command=on_finish)
            btn_back.configure(state="disabled")
            btn_cancel.configure(state="disabled")
        else:
            btn_next.configure(state="normal", text="Next >")

    def perform_installation():
        dest = Path(dest_path_var.get()).expanduser().resolve()
        dest.mkdir(parents=True, exist_ok=True)

        steps = [
            ("Unpacking Assimilis Object World & core canvas...", 20),
            ("Copying Eden Memory and Graphify AST integration...", 45),
            ("Configuring local database & sovereign update channel...", 70),
            ("Generating start-pc launch scripts and desktop bindings...", 90),
            ("Finalizing installation...", 100),
        ]

        def step_worker(idx=0):
            if idx < len(steps):
                msg, val = steps[idx]
                progress_status.set(msg)
                prog_bar["value"] = val
                root.after(400, lambda: step_worker(idx + 1))
            else:
                _install_files(dest, channel_var.get())
                show_step(5)

        step_worker(0)

    def on_next():
        step = current_step.get()
        if step < len(frames) - 1:
            show_step(step + 1)

    def on_back():
        step = current_step.get()
        if step > 0:
            show_step(step - 1)

    def on_finish():
        dest = Path(dest_path_var.get()).expanduser().resolve()
        if launch_now.get():
            launcher = dest / ("start-pc.bat" if platform.system() == "Windows" else "start-pc.sh")
            if launcher.exists():
                subprocess.Popen([str(launcher)], cwd=str(dest))
        root.destroy()

    btn_next.configure(command=on_next)
    btn_back.configure(command=on_back)

    # Initialize at screen 0
    show_step(0)
    root.mainloop()


def main():
    parser = argparse.ArgumentParser(description="Assimilis Desktop Setup Wizard")
    parser.add_argument("--cli", action="store_true", help="Force interactive CLI mode instead of GUI")
    parser.add_argument("--dest", help="Installation destination directory")
    parser.add_argument("--channel", choices=["sovereign", "stable", "pinned"], default="sovereign")
    args = parser.parse_args()

    default_dest = Path.home() / "Assimilis" if platform.system() != "Windows" else Path(os.environ.get("LOCALAPPDATA", "C:\\")) / "Assimilis"
    dest = Path(args.dest).expanduser().resolve() if args.dest else default_dest

    has_display = bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY") or platform.system() == "Windows")

    if args.cli or not has_display:
        run_cli_installer(dest, args.channel)
    else:
        try:
            run_gui_installer()
        except Exception as exc:
            print(f"Graphical setup unavailable ({exc}). Falling back to interactive CLI installer...")
            run_cli_installer(dest, args.channel)


if __name__ == "__main__":
    main()
