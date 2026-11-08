/**
 * Tiny persistent CLI state, used only to stop one-time hints from repeating.
 *
 * Deliberately not telemetry: nothing is sent anywhere and nothing identifying
 * is stored — the file holds counters for hints already shown on this machine,
 * the same shape as update-notifier's configstore. Stored under XDG_CONFIG_HOME
 * (falling back to ~/.config) so it never lands in the home directory root.
 *
 * Every operation fails silent. A read-only HOME, a sandboxed CI runner or an
 * unwritable config dir must degrade to "show the hint again", never to a
 * failed extraction.
 */
/**
 * True at most CLOUD_HINT_LIMIT times per machine, incrementing on each true.
 * Silenced by DEMBRANDT_NO_HINTS and by CI, so pipeline logs stay clean and a
 * CI runner with a fresh HOME never burns the budget meant for a human.
 */
export declare function consumeCloudHint(): boolean;
