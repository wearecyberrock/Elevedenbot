# Moved: the real business apps are installed natively

Owner, 2026-11-21: "use the actual GUI", "no Docker". The Docker setup that was here is gone. Its ERPNext and HRMS
part could never start: the image created no site and installed no HRMS, and Frappe cannot be served under `/erpnext/`.

The real OpenProject, ERPNext, Frappe HRMS, Chatwoot and Apache Superset are now installed directly on the server.
See [`../assimilis-real-apps/README.md`](../assimilis-real-apps/README.md).
