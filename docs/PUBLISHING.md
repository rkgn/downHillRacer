# Publish a campaign level

Publishing changes the local repository. It never commits, pushes or deploys. Keep the normal draft export as your editable backup. It retains Studio settings such as road locks.

## Prepare one level

1. From the repository root run `npm.cmd run studio`. Open [Level Studio](http://127.0.0.1:4174/tools/level-studio/).
2. Choose **New Level**, generate a draft or load a saved one. Set an unused Level Number for its position on the path. Customize roads, riders and objects. Check **Unlock & Rewards**. A required earlier level must already be published or included in this package.
3. **Save Draft**, then **Analyze Level**. Check landing margins, difficulty and earnings. **Playtest** the actual race. Test the final version with normal speed, including jumps and the finish. After edits, repeat these checks.
4. Choose **Prepare for Publication**. Review the counts, route, entry rules, earnings, warnings and available analysis. Fix blocking errors. Only after human review, check the playtest approval box and choose **Export publication package**. Ordinary **Export** saves a draft and cannot publish it.
5. In PowerShell, use the actual downloaded file path. Preview first.

```powershell
$package = "$HOME\Downloads\campaign-publication.json"
npm.cmd run publish:level -- "$package"
```

6. Read every proposed addition or replacement and warning. For additions, apply the same package with the following command.

```powershell
npm.cmd run publish:level -- "$package" --apply
```

7. Reload Studio and the normal game. Check the published entry in **Select Level**. On the winding path, verify the number, lock message, stars, wallet and Play action. Beyond ten markers, swipe up or down, use the mouse wheel or press Page Down or Page Up with focus on the map. Empty groups of ten are skipped. Verify the equipped board, results, next race and saved progress after reload.

## Publish several together

Open each generated result with **Open Draft**. Save, analyze and playtest each final version. Open **Prepare for Publication**, select the saved drafts you want and deselect the working draft if unnecessary. Click **Review selection**. Verify the whole list and approve only if you tested every version. Export one package. Use the same preview and apply commands once for the batch. A single error blocks the entire write.

## Replace an existing level

Reload Studio, then choose **Select Level → Edit published** for the exact level. The number stays fixed. Use **Duplicate Level** for a separate race. Edit, analyze, playtest, review and export as above. Preview and confirm each replacement name and version. A package containing replacements needs both flags.

```powershell
npm.cmd run publish:level -- "$package" --apply --replace
```

If another update landed, reopen the latest published version and repeat the review. An old draft with the same number cannot overwrite it. Use individual entry rules to avoid changing a shared group's requirements. Existing unlocks persist, so also test gates with a fresh browser profile. Never clear your regular save for this check.

## Troubleshooting

- A missing prerequisite may be a debug-only race. Choose a published level or include the required earlier draft.
- Reopen analysis after edits or a page reload. Reports are session-only. The approval box is a human declaration and clears when the selection changes.
- The command accepts trusted local Studio packages. If a prior process was interrupted, check for another running publisher before inspecting a leftover `src/content/published.json.pending`. The game reads only the completed registry.
- Run `npm.cmd run test:publication` for temporary-fixture regression checks. Leave visual acceptance pending until a human has tested the game.
