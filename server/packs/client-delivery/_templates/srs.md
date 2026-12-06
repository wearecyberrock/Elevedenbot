# SRS: {System name}

Software Requirements Specification for {Client name}. Rules: `_shared/srs-standard.md`.

| Version | Author | What changed | Date |
|---|---|---|---|
| 1.0 | Agentsar | First version | {YYYY-MM-DD} |

## 1 Overall description

### 1.1 Product context and need
{Who the client is, the problem, why it matters, what the system will change.}

### 1.2 Product functionality
1. {Each main function in one line.}

### 1.3 Stakeholders and users
1. {Role}: {what they need and what they may see or change.}

### 1.4 Operating environment
{Web, phone, tablet, desktop; browsers and operating systems.}

### 1.5 Design and implementation constraints
1. {Constraint and why.}

### 1.6 Assumptions and dependencies
Assumptions:
1. {Something we take as true that the system relies on.}

Dependencies:
1. {Something outside the system it relies on.}

## 2 Specific requirements

### 2.1 External interfaces
- Hardware: {devices}
- Software: {browsers, operating systems, other systems}
- Communications: {HTTPS, email, SMS, APIs}

### 2.2 Use cases

#### UC-01: {Name}
- Description: {one actor goal}
- Pre-condition: {what must be true first}
- Basic flow:
  1. {step}
- Alternate flows: {when the client said "sometimes", or none}
- Post-condition: {what is true after}

### 2.3 System features

#### F-01: {Name}
- Use case: UC-01
- Rationale: {why the client needs it, from the brief}
- Depends on: {F-NN, or none}
- Priority: {High | Medium | Low}
- Owner: {who on our side}
- User requirement: The system shall {...}
- System requirements:
  - SR-1: The system shall {...}
- Acceptance criteria:
  - AC-1 [SR-1]: {observable result}
- Test scenarios:
  - TS-1 [AC-1]: Verify that {...}

## 3 Non-functional requirements

### 3.1 Performance
1. {Measurable: time, users at once, volume.}

### 3.2 Safety and security
1. {Backups, soft delete, roles, HTTPS, input checks.}

### 3.3 Quality attributes
1. Maintainability: {...}
2. Usability: {...}
3. Reliability: {...}

## 4 Appendices

### 4.1 Interview summary
{Link to or summary of `../01_intake/output/brief.md`.}

### 4.2 Traceability matrix
{Paste the output of `python _tools/trace.py <this file> --matrix`.}

### 4.3 Change log
{Approved change requests that changed this SRS, by CR number.}
