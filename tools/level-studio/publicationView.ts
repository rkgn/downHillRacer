import { displayAnalysis } from "./analysisView";
import { copy, type Draft } from "./draft";
import { button, card, node, row, toggle } from "./inspector";
import { review, type Publication } from "./publication";

export function prepare(current: Draft, saved: Draft[]) {
  const drafts = copy([current, ...saved.filter(p => p.key !== current.key)]);
  const selected = new Set([drafts[0]]);
  const dialog = node(document.body, "dialog");
  dialog.onclose = () => dialog.remove();
  const bar = row(dialog);
  node(bar, "h2", "Prepare for Publication");
  button(bar, "Close", () => dialog.close());
  node(dialog, "p", "Choose the working draft and any saved drafts. Exporting leaves the campaign unchanged.");
  const list = row(dialog);
  for (const [i, d] of drafts.entries()) {
    toggle(list, (i ? "Saved" : "Working") + " · Level " + d.level.order + (d.update ? " replacement" : ""), !i, on => {
      if (on) selected.add(d); else selected.delete(d);
      body.replaceChildren();
      button(body, "Review selection (" + selected.size + ")", render, true).disabled = !selected.size;
    });
  }
  const body = node(dialog, "div");
  function render() {
    body.replaceChildren();
    const drafts = [...selected];
    const result = review(drafts);
    for (const change of result.changes) {
      const box = card(body);
      node(box, "h3", change.title);
      for (const line of change.details) node(box, "p", line);
    }
    for (const d of drafts) displayAnalysis(body, d);
    for (const w of result.warnings) node(body, "p", "Warning · " + w, "warn");
    for (const e of result.errors) node(body, "p", "Blocked · " + e, "error");
    if (result.errors.length) {
      node(body, "p", "Manual approval pending. Resolve the blocking issues before export.");
      return;
    }
    node(body, "p", "Validation passed · " + drafts.length + " selected");
    const status = node(body, "b", "Draft · manual approval pending");
    toggle(body, "I playtested and approve every selected version in the actual game.", false, approved => {
      status.textContent = approved ? "Ready for publication · playtest approved" : "Draft · manual approval pending";
      download.disabled = !approved;
    });
    const download = button(body, "Export publication package", () => {
      const pkg: Publication = { version: 1, drafts, playtestApproved: true };
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(pkg)], { type: "application/json" }));
      a.download = "campaign-publication.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, true);
    download.disabled = true;
    node(body, "p", "Preview in the repository with npm run publish:level -- <downloaded file>. Review the changes before applying.");
  }
  render();
  dialog.showModal();
}
