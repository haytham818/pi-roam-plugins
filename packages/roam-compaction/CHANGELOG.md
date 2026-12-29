## [0.1.0]

### Added

- First version: the **Compaction** settings entry in Pi's Settings (`roam.compaction.settings`, seeded in Pi) chooses automatic compaction's switch and thresholds: `reserveTokens` (room kept free for the answer: blocks to compact above `contextWindow - reserveTokens`), `backgroundTokens` (how far below the blocking threshold background compaction starts; 0 disables it) and `keepRecentTokens` (recent context a summary keeps verbatim).
- The saved policy is contributed as the session harness's `HarnessSettings.compaction`, followed live from the server: a change reaches every session, including sessions already open, from the next request. Empty fields use Durable's defaults; a conversation's own compaction settings still take precedence.
- Simplified Chinese texts for the settings part.
