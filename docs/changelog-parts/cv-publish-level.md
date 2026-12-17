## Curriculum vitae 0.5.2: the confirmation for showing a row is no longer worded as a deletion

*For every version of Curiosa. Nothing stored changes. The tool `cv_row_publish` still shows a row at once and is still never granted by default.*

### What changes for you

- **Showing a row of the résumé is no longer presented as destructive.** The tool only changes the visibility of one row; nothing is deleted. The assistant's access page now lists it as a publishing action (level "Publish"), not as an action that deletes (level "Manage"). Deleting a row (`cv_row_remove`) stays destructive.
- **If you set an assistant's access by area, the core asks for your agreement again.** The level of this tool is lower than before, and the core guard makes an access set by area wait for the owner's agreement when the level of a tool changes. Nothing is granted on its own.
- **A personal key with all powers no longer gets a line of its own in the history for this tool** (only the line `row.published` written by the module remains).

### For developers

- `modules/cv/module.json`: `cv_row_publish` drops `destructive: true` and declares `level: "publish"` (the computed level of a plain write is `prepare`; a declared level may only raise it). Not default, not in any starting profile (a write that is neither destructive nor default is `excluded`). The handler only calls `setShown`; it deletes nothing.
- The core's `mcp.safety` conformance check flags an action whose name contains `publish` without `destructive`: the module repository's exception list in the core must name `cv`/`cv_row_publish` (see the pull request).
- Version 0.5.2, `catalogue/index.json` regenerated. Tests: `tests/cv-publish.test.mjs`.
