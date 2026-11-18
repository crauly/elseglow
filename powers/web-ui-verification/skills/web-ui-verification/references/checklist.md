# UI observation checklist

Use for Step 2 and Step 3. Check only the items in scope.

## Layout and responsiveness
- No horizontal scroll at 390 px width. No clipped or overlapping elements.
- Touch targets are at least 44x44 px on mobile.
- Content stays inside the safe area; fixed bars do not cover text.
- Long ja and en strings wrap or truncate as designed.

## Readability
- Text over every background (the 6 backgrounds) is readable. Measure contrast with `browser_evaluate` on computed colors; body text needs 4.5:1, large text 3:1. Fix with a translucent backing, not by editing the image.
- The background position hints in `asset-manifest.json` are respected.

## Structure and accessibility (from `browser_snapshot`)
- One `h1`. Landmarks present. Interactive items have accessible names.
- Keyboard order matches visual order. Focus is visible.
- Language attribute matches the displayed language. No missing translation keys shown as raw keys.

## Elseglow rules
- Logged-out screens have no bottom tab bar and no floating post button.
- The public feed shows no author, time, thank-you count, ranking or "new" tab.
- Brand hierarchy: Elseglow as main heading; ひと灯り and the English subtitle smaller, only on main brand placements.
- The app icon is the provided file, unmodified.

## Errors
- Console: no errors; warnings are explained or ignored with a reason.
- Network: no failed requests, no request to an origin other than the allowed ones (localhost, elseglow.vercel.app).
