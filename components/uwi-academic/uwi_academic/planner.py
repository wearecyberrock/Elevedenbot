"""Unified Academic Calendar & Autonomous Study Planner for UWI Mona.
Merges official lectures/labs/tutorials with deadlines, exam schedules, syllabus topic progression,
study resource mappings, and schedules prioritized study blocks across all semester months.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, date, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from .db import AcademicDatabase

DAYS_OF_WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
TIMETABLE_SEED_PATH = Path("/root/workspace/hes-timetable-import.json")

# Semester 1 2026-2027 Anchor Date: Week 1 begins on Monday, August 31, 2026
SEMESTER_START = date(2026, 8, 31)

def parse_time_minutes(t_str: str) -> int:
    h, m = map(int, t_str.split(":"))
    return h * 60 + m


def format_minutes_time(minutes: int) -> str:
    h = minutes // 60
    m = minutes % 60
    return f"{h:02d}:{m:02d}"


# ══════════════════════════════════════════════════════════════════════════════
# Rich Syllabus Topics & Study Resources Mapped by Academic Week (Weeks 1 to 17)
# ══════════════════════════════════════════════════════════════════════════════
COURSE_WEEKLY_SYLLABUS: Dict[str, Dict[int, Dict[str, Any]]] = {
    "COMP2201": {
        1: {
            "topic": "Course Overview, Propositional Logic & Truth Tables",
            "quiz_topic": "Propositional Logic",
            "resources": [
                {"title": "COMP2201 Overview 2026-2027.pptx", "type": "slides", "url": "/api/assimilis/uwi/material-file?id=1934"},
                {"title": "Course Outline & Grading Policy", "type": "doc", "url": "/api/assimilis/uwi/material-file?id=96"},
                {"title": "Rosen Discrete Mathematics Ch 1.1 - 1.3", "type": "reading", "url": None}
            ]
        },
        2: {
            "topic": "Predicate Calculus, Sets & Assessed Tutorial 1",
            "quiz_topic": "Predicate Logic",
            "resources": [
                {"title": "Lecture 1b - Permutations and Combinations Ques.pptx", "type": "slides", "url": "/api/assimilis/uwi/material-file?id=1933"},
                {"title": "COMP2201 Assessed Tutorial Solution Group 1.pdf", "type": "pdf", "url": None},
                {"title": "Rosen Ch 2 Basic Structures: Sets & Functions", "type": "reading", "url": None}
            ]
        },
        3: {
            "topic": "Binomial Theorem, Pascal's Triangle & Master Theorem",
            "quiz_topic": "Master Theorem & Recurrence Relations",
            "resources": [
                {"title": "Lecture 3a - Binomial Theorem & Pascal's Triangle.pptx", "type": "slides", "url": None},
                {"title": "Lecture 3b - Master Theorem DETAIL.ppt", "type": "slides", "url": None},
                {"title": "Divide-and-Conquer Recurrence Bounds Summary.pdf", "type": "pdf", "url": None}
            ]
        },
        4: {
            "topic": "Combinatorics, Permutations & Circular Seating",
            "quiz_topic": "Circular Permutations",
            "resources": [
                {"title": "Combinatorics & Permutations Practice Problem Set.pdf", "type": "pdf", "url": None},
                {"title": "Circular Permutations Derivation Notes.pdf", "type": "pdf", "url": None}
            ]
        },
        5: {
            "topic": "Pigeonhole Principle & Generalized Pigeonhole Theorem",
            "quiz_topic": "Counting & Pigeonhole Principle",
            "resources": [
                {"title": "Rosen Ch 6.2 The Pigeonhole Principle.pdf", "type": "reading", "url": None},
                {"title": "Tutorial 5 Problem Set & Solutions.pdf", "type": "pdf", "url": None}
            ]
        },
        6: {
            "topic": "Combinations with Repetition & Stars and Bars Theorem",
            "quiz_topic": "Combinations with Repetition (Stars and Bars)",
            "resources": [
                {"title": "Stars & Bars Theorem Derivation Notes.pdf", "type": "pdf", "url": None},
                {"title": "Lecture 6 Combinatorial Proofs.pptx", "type": "slides", "url": None}
            ]
        },
        7: {
            "topic": "Principle of Inclusion-Exclusion & Set Partitions",
            "quiz_topic": "Inclusion-Exclusion Principle",
            "resources": [
                {"title": "Inclusion-Exclusion Theorem Notes.pdf", "type": "pdf", "url": None},
                {"title": "Mid-Semester Marathon Recordings & Slides.mp4", "type": "media", "url": None}
            ]
        },
        8: {
            "topic": "Linear Homogeneous & Non-Homogeneous Recurrences",
            "quiz_topic": "Linear Recurrence Relations",
            "resources": [
                {"title": "Solving Linear Recurrences Step-by-Step.pdf", "type": "pdf", "url": None},
                {"title": "Lecture 8 Characteristic Equation Method.ppt", "type": "slides", "url": None}
            ]
        },
        9: {
            "topic": "Ordinary Generating Functions & Sequence Modeling",
            "quiz_topic": "Generating Functions",
            "resources": [
                {"title": "COMP2201_Tutorial_9_Generating_Functions - Solns.pdf", "type": "pdf", "url": None},
                {"title": "Generating Functions Reference Guide.pdf", "type": "pdf", "url": None}
            ]
        },
        10: {
            "topic": "Generating Functions with Partial Fractions & Convolution",
            "quiz_topic": "Generating Functions",
            "resources": [
                {"title": "Generating Functions Advanced Techniques.pdf", "type": "pdf", "url": None},
                {"title": "Tutorial 10 Problem Set & Solutions.pdf", "type": "pdf", "url": None}
            ]
        },
        11: {
            "topic": "Graph Theory Fundamentals, Vertex Degrees & Handshaking Lemma",
            "quiz_topic": "Graph Theory & Trees",
            "resources": [
                {"title": "Graph Theory Lecture 11 Slides.pptx", "type": "slides", "url": None},
                {"title": "Rosen Ch 10 Graph Models & Isomorphism.pdf", "type": "reading", "url": None}
            ]
        },
        12: {
            "topic": "Trees, Spanning Trees, Tree Traversals & Assignment 2 Prep",
            "quiz_topic": "Graph Theory & Trees",
            "resources": [
                {"title": "COMP2201 Assignment 2 - Sem 1 2026-2027.pdf", "type": "pdf", "url": None},
                {"title": "Tree Data Structures & Graph Algorithms.pdf", "type": "pdf", "url": None}
            ]
        },
        13: {
            "topic": "Comprehensive Coursework Review & Past Exam Paper Workshop",
            "quiz_topic": "Comprehensive Curriculum Review",
            "resources": [
                {"title": "COMP2201 Exam Paper - December 2023.pdf", "type": "pdf", "url": None},
                {"title": "COMP2201 Exam Paper - December 2022.pdf", "type": "pdf", "url": None}
            ]
        },
        14: {
            "topic": "Final Exam Preparation & Review Marathon",
            "quiz_topic": "Master Theorem & Recurrence Relations",
            "resources": [
                {"title": "COMP2201 Exam Paper - December 2024.pdf", "type": "pdf", "url": None},
                {"title": "Formula Sheet & Proof Invariant Summary.pdf", "type": "doc", "url": None}
            ]
        },
        15: {
            "topic": "Independent Study & Practice Mock Exams",
            "quiz_topic": "Comprehensive Curriculum Review",
            "resources": [
                {"title": "December 2020 Sample Examination Paper.pdf", "type": "pdf", "url": None}
            ]
        },
        16: {
            "topic": "FINAL EXAMINATION: Friday, Dec 18, 4:00pm–6:00pm @ Main Mona Exam Center",
            "quiz_topic": "Comprehensive Curriculum Review",
            "resources": [
                {"title": "Official Central Mona Timetable & Seating Instructions.pdf", "type": "pdf", "url": None}
            ]
        },
        17: {
            "topic": "Semester 1 Concluded / Grade Verification",
            "quiz_topic": "General",
            "resources": []
        }
    },
    "COMP2130": {
        1: {
            "topic": "Introduction to UNIX Environment, Shell & C Toolchain",
            "quiz_topic": "Processes & System Calls",
            "resources": [
                {"title": "System Programming with C and Unix by Adam Hoover", "type": "book", "url": None},
                {"title": "Kernighan & Ritchie 2nd Ed Ch 1.pdf", "type": "reading", "url": None}
            ]
        },
        2: {
            "topic": "C Syntax, Types, Operators & GCC Compilation Flags",
            "quiz_topic": "Memory Architecture",
            "resources": [
                {"title": "WSL/Ubuntu on Windows 11 Guide.pdf", "type": "doc", "url": None},
                {"title": "Makefile Construction Tutorial.pdf", "type": "pdf", "url": None}
            ]
        },
        3: {
            "topic": "Pointers, Address Operator & Pointer Arithmetic",
            "quiz_topic": "Pointers & Memory Arithmetic",
            "resources": [
                {"title": "Hoover Ch 3 Pointers & Memory Addresses.pdf", "type": "reading", "url": None},
                {"title": "Lab 1 Pointer Practice Exercises.pdf", "type": "pdf", "url": None}
            ]
        },
        4: {
            "topic": "Arrays, Strings, Dynamic Memory Allocation (malloc, calloc, free)",
            "quiz_topic": "Dynamic Memory Allocation",
            "resources": [
                {"title": "Dynamic Memory Management in Linux.pdf", "type": "pdf", "url": None},
                {"title": "Valgrind Memory Leak Detection Guide.pdf", "type": "doc", "url": None}
            ]
        },
        5: {
            "topic": "Structs, Unions, Bitfields & Struct Memory Alignment",
            "quiz_topic": "Memory Architecture",
            "resources": [
                {"title": "C Struct Alignment & Byte Padding In-Depth.pdf", "type": "pdf", "url": None},
                {"title": "Lab 2 Complex Data Types.pdf", "type": "pdf", "url": None}
            ]
        },
        6: {
            "topic": "Low-level File I/O: open, read, write, close & lseek",
            "quiz_topic": "File I/O & System Calls",
            "resources": [
                {"title": "POSIX File Descriptors vs C stdio Streams.pdf", "type": "pdf", "url": None},
                {"title": "Hoover Ch 5 System Calls.pdf", "type": "reading", "url": None}
            ]
        },
        7: {
            "topic": "File Descriptors, Redirection & dup2 System Call",
            "quiz_topic": "File I/O & System Calls",
            "resources": [
                {"title": "Project 1 Shell Command Redirection Spec.pdf", "type": "pdf", "url": None},
                {"title": "Lab 3 I/O Redirection & Filters.pdf", "type": "pdf", "url": None}
            ]
        },
        8: {
            "topic": "Process Lifecycle, fork(), execvp() & waitpid()",
            "quiz_topic": "Processes & System Calls",
            "resources": [
                {"title": "UNIX Process Model & Zombie Process Prevention.pdf", "type": "pdf", "url": None},
                {"title": "Hoover Ch 7 Processes.pdf", "type": "reading", "url": None}
            ]
        },
        9: {
            "topic": "Inter-Process Communication: UNIX Pipes & FIFOs",
            "quiz_topic": "File I/O & System Calls",
            "resources": [
                {"title": "IPC with Anonymous Pipes & Named Pipes.pdf", "type": "pdf", "url": None},
                {"title": "Lab 4 Pipe IPC Programming.pdf", "type": "pdf", "url": None}
            ]
        },
        10: {
            "topic": "POSIX Signals & Signal Handling (sigaction, kill)",
            "quiz_topic": "UNIX Signals",
            "resources": [
                {"title": "Signal Safety & Reentrant Functions.pdf", "type": "pdf", "url": None},
                {"title": "Lab 5 Signal Trapping Exercises.pdf", "type": "pdf", "url": None}
            ]
        },
        11: {
            "topic": "Virtual Memory Architecture: Stack, Heap & Memory Mappings",
            "quiz_topic": "Memory Architecture",
            "resources": [
                {"title": "Linux x86-64 Virtual Memory Layout.pdf", "type": "pdf", "url": None},
                {"title": "Project 2 Overview - File integrity checker.pdf", "type": "pdf", "url": None}
            ]
        },
        12: {
            "topic": "Bitwise Operators, Bitmasks & Network Byte Ordering",
            "quiz_topic": "Pointers & Memory Arithmetic",
            "resources": [
                {"title": "Bitwise Manipulation Cookbook.pdf", "type": "doc", "url": None},
                {"title": "Endianness & htons/ntohs System Headers.pdf", "type": "pdf", "url": None}
            ]
        },
        13: {
            "topic": "Project 2 Code Review & Comprehensive Course Review",
            "quiz_topic": "Processes & System Calls",
            "resources": [
                {"title": "Project 2 Test Suite & Source Files.zip", "type": "code", "url": None},
                {"title": "Systems Programming Practice Exam.pdf", "type": "pdf", "url": None}
            ]
        },
        14: {
            "topic": "Final Exam Preparation Workshop",
            "quiz_topic": "Memory Architecture",
            "resources": [
                {"title": "COMP2130 Past Papers & Solutions 2022-2025.pdf", "type": "pdf", "url": None}
            ]
        },
        15: {
            "topic": "Study Week & Memory Buffer Overflow Drills",
            "quiz_topic": "Dynamic Memory Allocation",
            "resources": [
                {"title": "GDB Debugging & Memory Layout Summary Sheet.pdf", "type": "pdf", "url": None}
            ]
        },
        16: {
            "topic": "Pre-Exam Review & Practice",
            "quiz_topic": "Processes & System Calls",
            "resources": [
                {"title": "Summary Cheat Sheet - System Calls & Flags.pdf", "type": "pdf", "url": None}
            ]
        },
        17: {
            "topic": "FINAL EXAMINATION: Tuesday, Dec 22, 9:00am–12:00pm @ Main Mona Exam Center",
            "quiz_topic": "Processes & System Calls",
            "resources": [
                {"title": "Official Exam Regulations & Instructions.pdf", "type": "pdf", "url": None}
            ]
        }
    },
    "COMP2140": {
        1: {
            "topic": "Software Engineering Basics & Lifecycle Models",
            "quiz_topic": "Agile Methodology & Scrum",
            "resources": [
                {"title": "v1.0 Software Engineering Basics.pdf", "type": "slides", "url": None},
                {"title": "COMP2140 Course Outline SEM 1 2026-2027.pdf", "type": "doc", "url": None}
            ]
        },
        2: {
            "topic": "Agile Manifesto, Scrum Framework & Sprint Planning",
            "quiz_topic": "Agile Methodology & Scrum",
            "resources": [
                {"title": "Scrum Guide 2026.pdf", "type": "reading", "url": None},
                {"title": "Sprint Planning & Backlog Refinement Guide.pdf", "type": "doc", "url": None}
            ]
        },
        3: {
            "topic": "Requirements Engineering: User Stories & Acceptance Criteria",
            "quiz_topic": "Software Architecture & SOLID",
            "resources": [
                {"title": "Project Description 2026.pdf", "type": "doc", "url": None},
                {"title": "INVEST Criteria for Agile Stories.pdf", "type": "pdf", "url": None}
            ]
        },
        4: {
            "topic": "Software Architecture & SOLID Design Principles",
            "quiz_topic": "Software Architecture & SOLID",
            "resources": [
                {"title": "SOLID Principles in Object-Oriented Design.pdf", "type": "pdf", "url": None},
                {"title": "SE-2026-SDS-Template-COMP2140.docx", "type": "doc", "url": None}
            ]
        },
        5: {
            "topic": "GoF Creational Design Patterns (Singleton, Factory, Builder)",
            "quiz_topic": "Software Design Patterns",
            "resources": [
                {"title": "Design Patterns Elements of Reusable OO Software.pdf", "type": "book", "url": None},
                {"title": "Creational Patterns Code Samples.zip", "type": "code", "url": None}
            ]
        },
        6: {
            "topic": "GoF Structural Design Patterns (Adapter, Proxy, Decorator, Facade)",
            "quiz_topic": "Software Design Patterns",
            "resources": [
                {"title": "Structural Patterns Implementation Guide.pdf", "type": "pdf", "url": None},
                {"title": "Tutorial 6 Design Patterns Quiz.pdf", "type": "pdf", "url": None}
            ]
        },
        7: {
            "topic": "GoF Behavioral Design Patterns (Observer, Strategy, Command)",
            "quiz_topic": "Software Design Patterns",
            "resources": [
                {"title": "Behavioral Patterns & Event-Driven Systems.pdf", "type": "pdf", "url": None},
                {"title": "Project Milestone 1 SDS Submission Specs", "type": "doc", "url": None}
            ]
        },
        8: {
            "topic": "Software Verification: Unit Testing, TDD & Automated Frameworks",
            "quiz_topic": "Software Testing & Verification",
            "resources": [
                {"title": "Test-Driven Development by Example.pdf", "type": "reading", "url": None},
                {"title": "Automated Testing Frameworks.pdf", "type": "pdf", "url": None}
            ]
        },
        9: {
            "topic": "Integration Testing, Mocking & Boundary Value Analysis",
            "quiz_topic": "Software Testing & Verification",
            "resources": [
                {"title": "Black-Box vs White-Box Testing Strategies.pdf", "type": "pdf", "url": None},
                {"title": "Lab 7 Test Suite Architecture.pdf", "type": "pdf", "url": None}
            ]
        },
        10: {
            "topic": "Version Control Hygiene, Git Flow & CI/CD Pipelines",
            "quiz_topic": "Software Architecture & SOLID",
            "resources": [
                {"title": "Git Branching Strategies & Merge Conflict Triage.pdf", "type": "pdf", "url": None},
                {"title": "GitHub Actions CI Guide.pdf", "type": "doc", "url": None}
            ]
        },
        11: {
            "topic": "Software Metrics, Cyclomatic Complexity & Code Smells",
            "quiz_topic": "Software Testing & Verification",
            "resources": [
                {"title": "Refactoring: Improving the Design of Existing Code.pdf", "type": "book", "url": None},
                {"title": "Cyclomatic Complexity Calculation Sheet.pdf", "type": "pdf", "url": None}
            ]
        },
        12: {
            "topic": "Project Presentations & Sprint Demo Walkthrough",
            "quiz_topic": "Agile Methodology & Scrum",
            "resources": [
                {"title": "Project Final Deliverable Rubric.pdf", "type": "doc", "url": None},
                {"title": "Peer Review Guidelines.pdf", "type": "pdf", "url": None}
            ]
        },
        13: {
            "topic": "Coursework Wrap-Up & Final Exam Review",
            "quiz_topic": "Software Design Patterns",
            "resources": [
                {"title": "COMP2140 Final Examination Study Guide.pdf", "type": "pdf", "url": None},
                {"title": "Past Exam Questions with Marking Rubric.pdf", "type": "pdf", "url": None}
            ]
        },
        14: {
            "topic": "FINAL EXAMINATION: Wednesday, Dec 02, 9:00am–12:00pm @ Main Mona Exam Center",
            "quiz_topic": "Software Design Patterns",
            "resources": [
                {"title": "Official Central Mona Timetable & Seating Instructions.pdf", "type": "pdf", "url": None}
            ]
        }
    },
    "COMP2190": {
        1: {
            "topic": "Introduction to Networking & Course Expectations",
            "quiz_topic": "OSI & TCP/IP Model",
            "resources": [
                {"title": "COMP2190 Syllabus.pdf", "type": "doc", "url": None},
                {"title": "Lecture 0: Introduction and Expectations.pdf", "type": "slides", "url": None}
            ]
        },
        2: {
            "topic": "Layered Network Architecture & OSI 7-Layer vs TCP/IP Model",
            "quiz_topic": "OSI & TCP/IP Model",
            "resources": [
                {"title": "Kurose & Ross Computer Networking Ch 1.pdf", "type": "reading", "url": None},
                {"title": "Protocol Data Units Reference.pdf", "type": "pdf", "url": None}
            ]
        },
        3: {
            "topic": "Physical & Data Link Layers: Ethernet, Framing & MAC Addressing",
            "quiz_topic": "OSI & TCP/IP Model",
            "resources": [
                {"title": "CSMA/CD & Framing Mechanisms.pdf", "type": "pdf", "url": None},
                {"title": "Wireshark Packet Analysis Lab 1.pdf", "type": "pdf", "url": None}
            ]
        },
        4: {
            "topic": "Network Layer & IPv4 Addressing: Classful vs Classless (CIDR)",
            "quiz_topic": "IP Addressing & Subnetting",
            "resources": [
                {"title": "IPv4 Subnetting & CIDR Calculation Guide.pdf", "type": "pdf", "url": None},
                {"title": "Subnetting Problem Set 1.pdf", "type": "pdf", "url": None}
            ]
        },
        5: {
            "topic": "Subnetting Drills, Variable Length Subnet Masking (VLSM)",
            "quiz_topic": "IP Addressing & Subnetting",
            "resources": [
                {"title": "VLSM Design Patterns & Routing Summarization.pdf", "type": "pdf", "url": None},
                {"title": "Tutorial 4 Subnetting Solutions.pdf", "type": "pdf", "url": None}
            ]
        },
        6: {
            "topic": "Routing Protocols: Distance Vector, Link State & Dijkstra's Algorithm",
            "quiz_topic": "OSI & TCP/IP Model",
            "resources": [
                {"title": "Dijkstra Shortest Path Algorithm Step-by-Step.pdf", "type": "pdf", "url": None},
                {"title": "Routing Information Protocol Notes.pdf", "type": "pdf", "url": None}
            ]
        },
        7: {
            "topic": "Transport Layer: UDP Datagrams vs TCP Reliable Byte Stream",
            "quiz_topic": "Transport Protocols & TCP",
            "resources": [
                {"title": "TCP RFC 793 Specification Summary.pdf", "type": "pdf", "url": None},
                {"title": "Wireshark Lab 2 TCP Analysis.pdf", "type": "pdf", "url": None}
            ]
        },
        8: {
            "topic": "TCP Connection Lifecycle: 3-Way Handshake & Connection Teardown",
            "quiz_topic": "Transport Protocols & TCP",
            "resources": [
                {"title": "TCP Handshake & State Transition Diagram.pdf", "type": "pdf", "url": None},
                {"title": "Midterm exam (2020) Sample Paper.pdf", "type": "pdf", "url": None}
            ]
        },
        9: {
            "topic": "TCP Flow Control (Sliding Window) & Congestion Control (Tahoe/Reno)",
            "quiz_topic": "Transport Protocols & TCP",
            "resources": [
                {"title": "TCP Congestion Control Algorithms (AIMD).pdf", "type": "pdf", "url": None},
                {"title": "Tutorial 8 Transport Layer.pdf", "type": "pdf", "url": None}
            ]
        },
        10: {
            "topic": "Application Layer: HTTP/1.1, HTTP/2, HTTP/3 & WebSockets",
            "quiz_topic": "Application Layer & HTTP",
            "resources": [
                {"title": "HTTP Request/Response Header Specifications.pdf", "type": "pdf", "url": None},
                {"title": "RESTful Architecture & API Design.pdf", "type": "doc", "url": None}
            ]
        },
        11: {
            "topic": "Domain Name System (DNS) Architecture & Email Protocols",
            "quiz_topic": "Application Layer & DNS",
            "resources": [
                {"title": "DNS Hierarchical Resolution & Record Types.pdf", "type": "pdf", "url": None},
                {"title": "SMTP, POP3, IMAP Protocol Notes.pdf", "type": "pdf", "url": None}
            ]
        },
        12: {
            "topic": "Socket Programming in C/Python: TCP Client-Server Lifecycle",
            "quiz_topic": "Application Layer & HTTP",
            "resources": [
                {"title": "Socket Programming API Reference.pdf", "type": "doc", "url": None},
                {"title": "Client-Server Code Examples.zip", "type": "code", "url": None}
            ]
        },
        13: {
            "topic": "Network Security: TLS Handshake, Public-Key Encryption & Firewalls",
            "quiz_topic": "Transport Protocols & TCP",
            "resources": [
                {"title": "TLS 1.3 Cryptographic Handshake Flow.pdf", "type": "pdf", "url": None},
                {"title": "Network Security Fundamentals.pdf", "type": "pdf", "url": None}
            ]
        },
        14: {
            "topic": "Semester Review & Past Exam Marathon",
            "quiz_topic": "IP Addressing & Subnetting",
            "resources": [
                {"title": "COMP2190 Comprehensive Past Papers 2021-2024.pdf", "type": "pdf", "url": None}
            ]
        },
        15: {
            "topic": "Study Week & Active Recall Drills",
            "quiz_topic": "Transport Protocols & TCP",
            "resources": [
                {"title": "Net-Centric Computing Formula & Port Number Sheet.pdf", "type": "doc", "url": None}
            ]
        },
        16: {
            "topic": "FINAL EXAMINATION: Monday, Dec 14, 1:00pm–3:00pm @ Main Mona Exam Center",
            "quiz_topic": "IP Addressing & Subnetting",
            "resources": [
                {"title": "Official Central Mona Timetable & Seating Instructions.pdf", "type": "pdf", "url": None}
            ]
        }
    },
    "FOUN1014": {
        1: {
            "topic": "Academic Community, Engagement & Group Dynamics",
            "quiz_topic": "Annotated Bibliography & Evaluation",
            "resources": [
                {"title": "Lecture 1 - Introduction to the Academic Community.pdf", "type": "slides", "url": None},
                {"title": "FOUN1014 Course Outline and Schedule.pdf", "type": "doc", "url": None}
            ]
        },
        2: {
            "topic": "Rhetorical Analysis: Ethos, Pathos, Logos & Critical Reading",
            "quiz_topic": "Rhetorical Analysis (Ethos, Pathos, Logos)",
            "resources": [
                {"title": "Lecture 2 - Critical Reading 1 - Rhetorical Analysis.pdf", "type": "slides", "url": None},
                {"title": "Rhetorical Analysis - Reading 1.pdf", "type": "pdf", "url": None}
            ]
        },
        3: {
            "topic": "Summarizing, Paraphrasing & Avoiding Patchwriting",
            "quiz_topic": "Plagiarism & Paraphrasing Integrity",
            "resources": [
                {"title": "APA 7th Edition In-Text Citation Quick Guide.pdf", "type": "pdf", "url": None},
                {"title": "Initial Reflection Guidelines.pdf", "type": "doc", "url": None}
            ]
        },
        4: {
            "topic": "Senior Research Project (SRP) Proposal & Problem Statement",
            "quiz_topic": "Senior Research Project (SRP)",
            "resources": [
                {"title": "SRP Proposal Evaluation Form.pdf", "type": "doc", "url": None},
                {"title": "Developing a Feasible STEM Research Question.pdf", "type": "pdf", "url": None}
            ]
        },
        5: {
            "topic": "Source Evaluation & CRAAP Test for Peer-Reviewed Literature",
            "quiz_topic": "Annotated Bibliography & Evaluation",
            "resources": [
                {"title": "Evaluating Scholarly Journal Credibility.pdf", "type": "pdf", "url": None},
                {"title": "Mona Library Database Search Strategies.pdf", "type": "doc", "url": None}
            ]
        },
        6: {
            "topic": "The Writing Process: Paragraph Unity & Topic Sentences",
            "quiz_topic": "Paragraph Development & Structure",
            "resources": [
                {"title": "Lecture 6 - Writing Process 3 Body Paragraphs.pdf", "type": "slides", "url": None},
                {"title": "Paragraph Structure & Coherence.ppt", "type": "slides", "url": None}
            ]
        },
        7: {
            "topic": "Sentence Mechanics: Comma Splices, Run-ons & Fragments",
            "quiz_topic": "Sentence Mechanics & Editing",
            "resources": [
                {"title": "Run-On Sentences Practice Exercise.pdf", "type": "pdf", "url": None},
                {"title": "Subject-Verb Agreement Tips.doc", "type": "doc", "url": None}
            ]
        },
        8: {
            "topic": "Annotation & Synthesis of Multiple Sources",
            "quiz_topic": "Synthesis & Rhetorical Analysis",
            "resources": [
                {"title": "Synthesis Matrix Template.docx", "type": "doc", "url": None},
                {"title": "Annotation & Synthesis Assignment Rubric.pdf", "type": "pdf", "url": None}
            ]
        },
        9: {
            "topic": "Ethical Use of AI in Research & UWI Integrity Code",
            "quiz_topic": "AI Ethics & Academic Integrity",
            "resources": [
                {"title": "UWI Mona AI Usage Policy & Citation Guidance.pdf", "type": "pdf", "url": None},
                {"title": "Self-Help Grammar Exercises.doc", "type": "doc", "url": None}
            ]
        },
        10: {
            "topic": "Drafting the SRP Literature Review & Thesis Argument",
            "quiz_topic": "Senior Research Project (SRP)",
            "resources": [
                {"title": "Literature Review Sample Excerpts.pdf", "type": "pdf", "url": None},
                {"title": "Constructing Defensible Scientific Theses.pdf", "type": "pdf", "url": None}
            ]
        },
        11: {
            "topic": "Scientific Poster Design & Presentation Techniques",
            "quiz_topic": "Scientific Poster Presentation",
            "resources": [
                {"title": "Lecture 10 - Developing a Poster Presentation.pdf", "type": "slides", "url": None},
                {"title": "Scientific Poster Template 48x36.pptx", "type": "slides", "url": None}
            ]
        },
        12: {
            "topic": "Peer Review, Editing & SRP Revision Protocols",
            "quiz_topic": "Sentence Mechanics & Editing",
            "resources": [
                {"title": "Peer Review Checklist for Scientific Prose.pdf", "type": "pdf", "url": None},
                {"title": "Transition Words & Academic Phrasing.doc", "type": "doc", "url": None}
            ]
        },
        13: {
            "topic": "Final SRP Portfolio Assembly & Submission",
            "quiz_topic": "Senior Research Project (SRP)",
            "resources": [
                {"title": "SRP Final Submission Checklist.pdf", "type": "pdf", "url": None},
                {"title": "Reflective Overview Writing Guidelines.pdf", "type": "doc", "url": None}
            ]
        },
        14: {
            "topic": "Coursework Evaluation & Portfolio Grading (100% Coursework)",
            "quiz_topic": "Senior Research Project (SRP)",
            "resources": [
                {"title": "Continuous Assessment Portfolio Assessment.pdf", "type": "pdf", "url": None}
            ]
        }
    }
}


class AcademicPlanner:
    def __init__(self, db: AcademicDatabase):
        self.db = db

    def seed_official_timetable(self, force: bool = False) -> int:
        """Seeds official UWI timetable from hes-timetable-import.json if table is empty or forced."""
        existing = self.db.list_timetable_events()
        if existing and not force:
            return len(existing)

        if not TIMETABLE_SEED_PATH.exists():
            return 0

        with open(TIMETABLE_SEED_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)

        classes = data.get("classes", [])
        locations = data.get("locations_by_section", {})

        count = 0
        for item in classes:
            full_title = item.get("title", "")
            code = full_title.split("-")[0] if "-" in full_title else full_title
            day = item.get("day", "").lower()
            start = item.get("start", "")
            end = item.get("end", "")
            loc = locations.get(full_title, "Campus")

            # Determine event type
            etype = "Lecture"
            if "-B" in full_title or "LAB" in full_title.upper():
                etype = "Lab"
            elif "-T" in full_title or "TUT" in full_title.upper():
                etype = "Tutorial"
            elif "-S" in full_title or "SEM" in full_title.upper():
                etype = "Seminar"

            self.db.seed_timetable_event(
                course_code=code,
                title=f"{code} {etype} ({full_title})",
                day_of_week=day,
                start_time=start,
                end_time=end,
                location=loc,
                event_type=etype,
            )
            count += 1
        return count

    def get_weekly_calendar(self) -> Dict[str, List[Dict[str, Any]]]:
        """Returns timetable organized by day of week (mon-sun)."""
        self.seed_official_timetable()
        events = self.db.list_timetable_events()
        week: Dict[str, List[Dict[str, Any]]] = {d: [] for d in DAYS_OF_WEEK}
        for ev in events:
            d = ev.get("day_of_week", "").lower()
            if d in week:
                week[d].append(ev)
        return week

    def get_academic_week(self, target_date: date) -> int:
        """Computes the academic week index relative to Semester 1 anchor date (Aug 31, 2026)."""
        delta_days = (target_date - SEMESTER_START).days
        if delta_days < 0:
            return 1
        return (delta_days // 7) + 1

    def get_semester_calendar(self, year: Optional[int] = None, month: Optional[int] = None) -> Dict[str, Any]:
        """
        Generates full-month, week, and day calendar data with:
        - All calendar dates for any selected month across the academic year (Aug 2026 to Jan 2027)
        - Day-by-day classes with syllabus topics, study resources, and direct quiz links
        - Assignment deadlines, quizzes, final exams, and study sessions mapped to specific dates
        """
        self.seed_official_timetable()
        JAMAICA_TZ = timezone(timedelta(hours=-5))
        now = datetime.now(JAMAICA_TZ)
        today_date = now.date()

        if year is None:
            year = today_date.year
        if month is None:
            month = today_date.month

        # Available semester months
        available_months = [
            {"key": "2026-08", "year": 2026, "month": 8, "name": "August 2026", "semester": "Semester 1 (Start)"},
            {"key": "2026-09", "year": 2026, "month": 9, "name": "September 2026", "semester": "Semester 1"},
            {"key": "2026-10", "year": 2026, "month": 10, "name": "October 2026", "semester": "Semester 1 (Mid-Terms)"},
            {"key": "2026-11", "year": 2026, "month": 11, "name": "November 2026", "semester": "Semester 1 (Coursework)"},
            {"key": "2026-12", "year": 2026, "month": 12, "name": "December 2026", "semester": "Semester 1 (Final Exams)"},
            {"key": "2027-01", "year": 2027, "month": 1, "name": "January 2027", "semester": "Winter Break / Sem 2"},
        ]

        # Calculate month date range
        first_day = date(year, month, 1)
        next_month_year = year + (1 if month == 12 else 0)
        next_month_val = 1 if month == 12 else month + 1
        next_first_day = date(next_month_year, next_month_val, 1)
        total_days = (next_first_day - first_day).days

        # Pre-fetch activities, exams, study sessions, timetable
        all_activities = self.db.list_activities()
        all_exams = self.db.list_exams()
        all_study = self.db.list_study_sessions()
        weekly_events = self.get_weekly_calendar()

        days_data: List[Dict[str, Any]] = []

        for d_num in range(1, total_days + 1):
            cur_date = date(year, month, d_num)
            date_str = cur_date.strftime("%Y-%m-%d")
            day_abbr = DAYS_OF_WEEK[cur_date.weekday()]
            day_name = cur_date.strftime("%A")
            acad_week = self.get_academic_week(cur_date)
            is_today = (cur_date == today_date)

            # 1. Classes for this day of the week
            day_classes_raw = weekly_events.get(day_abbr, [])
            day_classes = []
            for c in day_classes_raw:
                code = c.get("course_code", "").upper()
                syllabus_info = COURSE_WEEKLY_SYLLABUS.get(code, {}).get(acad_week, {})
                topic = syllabus_info.get("topic") or f"{code} Unit {acad_week} Topic"
                quiz_topic = syllabus_info.get("quiz_topic") or topic
                resources = syllabus_info.get("resources") or []

                day_classes.append({
                    "id": c.get("id"),
                    "course_code": code,
                    "title": c.get("title"),
                    "event_type": c.get("event_type", "Lecture"),
                    "start_time": c.get("start_time"),
                    "end_time": c.get("end_time"),
                    "location": c.get("location", "Campus"),
                    "topic": topic,
                    "topic_for_day": topic,
                    "quiz_topic": quiz_topic,
                    "resources": [r.get("title", str(r)) if isinstance(r, dict) else str(r) for r in resources],
                    "resources_needed": [r.get("title", str(r)) if isinstance(r, dict) else str(r) for r in resources],
                    "resources_detailed": resources,
                })

            # Sort classes by start time
            day_classes.sort(key=lambda x: parse_time_minutes(x["start_time"]) if ":" in x.get("start_time", "") else 0)

            # 2. Deadlines on this specific date
            day_deadlines = []
            for act in all_activities:
                due_ts = act.get("due_timestamp")
                matched = False
                if due_ts:
                    act_date = datetime.fromtimestamp(due_ts, tz=JAMAICA_TZ).date()
                    if act_date == cur_date:
                        matched = True
                else:
                    due_str = act.get("due_date_str") or ""
                    clean_due = re.sub(r'<[^>]+>', '', due_str).strip()
                    # Check text matches like "18 September" or "16 October" or "30 October" or "23 November"
                    month_name = cur_date.strftime("%B")
                    day_pattern = f"{cur_date.day} {month_name}"
                    alt_pattern = f"{month_name} {cur_date.day}"
                    if day_pattern in clean_due or alt_pattern in clean_due:
                        matched = True

                if matched:
                    day_deadlines.append({
                        "id": act.get("id"),
                        "title": act.get("title"),
                        "course_shortname": act.get("course_shortname"),
                        "mod_type": act.get("mod_type"),
                        "submission_status": act.get("submission_status"),
                        "due_date_str": act.get("due_date_str"),
                        "url": act.get("url"),
                        "deadline_status": act.get("deadline_status"),
                    })

            # 3. Exams on this date
            day_exams = []
            for ex in all_exams:
                ex_date_str = ex.get("exam_date", "")
                month_name = cur_date.strftime("%B")
                # e.g., "December 02, 2026" or "December 2, 2026"
                matched_exam = False
                if f"{month_name} {cur_date.day:02d}, {year}" in ex_date_str or f"{month_name} {cur_date.day}, {year}" in ex_date_str:
                    matched_exam = True

                if matched_exam:
                    day_exams.append(ex)

            # 4. Study sessions on this date
            day_study = [s for s in all_study if s.get("scheduled_date") == date_str]

            days_data.append({
                "date": date_str,
                "day_num": d_num,
                "day_of_week": day_abbr,
                "day_name": day_name,
                "academic_week": acad_week,
                "academic_week_label": f"Week {acad_week}" if acad_week <= 13 else ("Revision Week" if acad_week == 14 else "Exam Week"),
                "is_today": is_today,
                "classes": day_classes,
                "deadlines": day_deadlines,
                "exams": day_exams,
                "study_sessions": day_study,
                "total_items": len(day_classes) + len(day_deadlines) + len(day_exams) + len(day_study),
            })

        return {
            "status": "ok",
            "year": year,
            "month": month,
            "month_name": first_day.strftime("%B %Y"),
            "total_days": total_days,
            "first_day_of_week": first_day.weekday(),  # 0=Mon, 6=Sun
            "available_months": available_months,
            "days": days_data,
        }

    def generate_study_plan(self, days_ahead: int = 14) -> List[Dict[str, Any]]:
        """
        Generates conflict-free study sessions prioritized by approaching deadlines.
        Allocates study blocks in free windows outside university classes.
        """
        self.seed_official_timetable()
        self.db.clear_study_sessions()

        activities = self.db.list_activities(unsubmitted_only=True, only_upcoming=True)
        if not activities:
            return []

        events_by_day = self.get_weekly_calendar()
        occupied_slots_by_day: Dict[str, List[Tuple[int, int]]] = {}
        for day, evs in events_by_day.items():
            slots = []
            for ev in evs:
                st = parse_time_minutes(ev["start_time"])
                et = parse_time_minutes(ev["end_time"])
                slots.append((st, et))
            slots.sort()
            occupied_slots_by_day[day] = slots

        DEFAULT_WINDOWS = [
            (480, 600),   # 8:00am - 10:00am
            (900, 1020),  # 3:00pm - 5:00pm
            (1140, 1290), # 7:00pm - 9:30pm
        ]

        JAMAICA_TZ = timezone(timedelta(hours=-5))
        now = datetime.now(JAMAICA_TZ)
        sessions_created = []

        sorted_acts = sorted(
            activities,
            key=lambda x: (x["due_timestamp"] if x["due_timestamp"] else 9999999999)
        )

        scheduled_by_date: Dict[str, List[Tuple[int, int]]] = {}

        for act in sorted_acts[:12]:
            due_ts = act.get("due_timestamp")
            course_code = act.get("course_shortname", "UWI").split()[0]
            title = act.get("title", "Coursework")

            priority = "NORMAL"
            sessions_needed = 2
            if due_ts:
                hours_left = (due_ts - now.timestamp()) / 3600
                if hours_left < 48:
                    priority = "CRITICAL"
                    sessions_needed = 3
                elif hours_left < 120:
                    priority = "HIGH"
                    sessions_needed = 2
                else:
                    priority = "MEDIUM"
                    sessions_needed = 1
            else:
                priority = "MEDIUM"
                sessions_needed = 1

            allocated = 0
            for day_offset in range(days_ahead):
                if allocated >= sessions_needed:
                    break

                target_dt = now + timedelta(days=day_offset)
                date_str = target_dt.strftime("%Y-%m-%d")
                day_name = DAYS_OF_WEEK[target_dt.weekday()]

                if due_ts and target_dt.timestamp() > due_ts:
                    break

                class_blocks = occupied_slots_by_day.get(day_name, [])
                booked_blocks = scheduled_by_date.setdefault(date_str, [])

                for w_start, w_end in DEFAULT_WINDOWS:
                    if allocated >= sessions_needed:
                        break

                    slot_duration = 90
                    slot_start = w_start
                    slot_end = slot_start + slot_duration

                    collision = False
                    for c_start, c_end in class_blocks:
                        if max(slot_start, c_start) < min(slot_end, c_end):
                            collision = True
                            break

                    for b_start, b_end in booked_blocks:
                        if max(slot_start, b_start) < min(slot_end, b_end):
                            collision = True
                            break

                    if not collision:
                        booked_blocks.append((slot_start, slot_end))
                        s_id = self.db.save_study_session(
                            course_code=course_code,
                            activity_id=act["id"],
                            task_title=f"Focus Study: {title}",
                            scheduled_date=date_str,
                            start_time=format_minutes_time(slot_start),
                            end_time=format_minutes_time(slot_end),
                            duration_minutes=slot_duration,
                            priority=priority,
                            reason=f"Preparation for upcoming {act.get('mod_type', 'task')} ({priority} priority)",
                        )
                        sessions_created.append({
                            "id": s_id,
                            "course_code": course_code,
                            "task_title": title,
                            "date": date_str,
                            "time": f"{format_minutes_time(slot_start)} - {format_minutes_time(slot_end)}",
                            "priority": priority,
                        })
                        allocated += 1

        return sessions_created
