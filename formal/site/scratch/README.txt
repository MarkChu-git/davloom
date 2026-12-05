Scratch checks that put the TLC traces against the real code. They were run from
/tmp/claude-0/s/783978748665/scratchpad/site-* with `bun <file>` (the .mjs files import
playwright-core from the repo's node_modules and a Chromium at /opt/pw-browsers; the page
scripts serve apps/site/dist/client, a production build, with Bun.serve). Paths are the ones of
that machine; adjust them. They change nothing in the repo.

anchors.ts          heading ids of every doc page, English vs Chinese        -> {same: 3, diff: 52}
pages.ts            prerendered page set vs sitemap page set                  -> 82 = 82, equal
newtab.mjs          Ctrl/middle-click on the language item with stored "en"   -> new tab ends on /docs/quickstart
glyph.mjs           stored light + OS dark: theme glyph before/after hydration -> moon look, then a 500 ms transition
flicker.html/.mjs   rAF loop + ResizeObserver, with and without a redraw      -> bug: 180/180 blank, fix: 0/180 (flicker_analyze.py)
menu_back.mjs, menu_forward.mjs   open menu, navigate, history Back/Forward   -> menu does NOT reopen (finding refuted)
menu_samepage.mjs   tap the menu link of the page already shown               -> menu stays open
