# Persistent Install Assimilis footer

Install Assimilis is the final footer control in both the desktop rail and phone
navigation drawer, below Settings and Account. It remains outside `.as-nav-scroll`
so scrolling navigation does not move or hide it. Native reordering is repaired
idempotently by moving the existing node; install listeners are not cloned.

The existing installation dialog, browser eligibility, prompt ownership and
installed-event semantics are unchanged. No provider, account or session data
changes and no service restart are required. Existing tabs need a refresh;
`install-footer-v1` cache-busts the navigation adapter.

Verification: a new placement regression failed on the previous source, then all
20 selected account, install and composed-mobile tests passed after the fix.
Coverage includes 1440px desktop, 390px phone and 320px short phone layouts,
scroll independence, native relocation repair, popup opening and draft retention.
A separate tool-free signed-in review returned no blocking logic/security issues.
These checks do not claim a new physical-device installation was performed.

Rollback: revert the scoped navigation/test/HTML commit; no data migration.
