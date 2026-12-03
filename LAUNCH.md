# RizzCut: launch checklist

| Item | Status |
|---|---|
| Host over HTTPS | ✅ Preview live at https://scratch-5r6m19-preview.freebuff.site (HSTS header set) |
| Domain | ⬜ None configured — the app runs on the Sites preview hostname; add a custom domain in Sites → Domains when you want one |
| Production publish | ⬜ Not done: preview only. Publishing production is the user's call (Sites → Publish) |
| Environment variables / secrets | ✅ None needed. Zero API keys, no backend, no accounts |
| Security headers | ✅ `_headers`: CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy (verified on the live origin) |
| 404 behaviour | ✅ Unknown paths return HTTP 404 |
| Manifest / installability | ✅ `manifest.json` 200 on the live origin, 192/512/maskable icons, `theme-color`, apple meta |
| SEO | ⬜ Deliberately minimal: an app shell has a title and a description, no sitemap. Add meta/OG tags if it gets a marketing page |
| Analytics | ⬜ None. Add only with a consent story |
| Legal pages | ⬜ None. The app collects nothing, uploads nothing and has no accounts — a privacy note is only needed if analytics or a store listing is added |
| Email | n/a — the app sends no mail |
| Monitoring | ⬜ Sites shows request/CPU quotas and deploy history; add an uptime check if it becomes business-critical |
| Backups | ✅ Source is in the workspace and in `rizzcut-app.zip`; projects are user-owned JSON files on their own device |
| Rollback | ✅ Sites keeps every deploy; redeploy the previous build or revert the files and deploy again |
| Accessibility | ✅ 0 axe violations at 390 and 1440, landmarks, labels, 4.5:1 text |
| Mobile platform | ✅ Safe-area insets, `100dvh`, 16 px inputs, gated hover, no tap highlight, `overscroll-behavior`, touch-sized targets |
| App store listing | n/a — this is an installable web app, not a native binary. TestFlight/Play do not apply |
| Handover notes | ✅ `README.md` (run, deploy, rollback), `BRIEF.md`, `PLAN.md`, `DESIGN.md`, `TEST-PLAN.md`, `TEST-REPORT.md`, `SECURITY-REVIEW.md` |

## Still open before a production launch

1. Publish production from Sites (needs the user's go-ahead).
2. Test on one real iPhone and one real Android phone — notch, keyboard, tap feel.
3. Run Lighthouse mobile and OWASP ZAP against the live origin.
4. Optional: custom domain.
