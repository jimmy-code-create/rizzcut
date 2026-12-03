# Security review — Motion editor

Date: 22 November 2026
Scope: the layered-editing feature and the static app it ships in.

## Attack surface

Motion is a static, offline-first browser editor. There is no backend, database,
account system, payment flow, webhook or server-side file handling. The shipped
runtime is `index.html`, `test.html`, `css/`, `js/`, `assets/`, `examples/` and
`schema/`.

What an attacker can reach:

- **Project JSON** opened with File → Open, dropped onto the page, loaded by the
  local CLI/MCP server, or passed to `window.motionAI`.
- **Media files** chosen by the user, kept as in-memory blob URLs.
- **Media URLs** already present in a project (`https:`, `assets/…`,
  `local://…`).
- **The AI bridge** (`window.motionAI`), which is same-origin only and has the
  same power as the editor UI.
- **The local CLI and MCP server** (`tools/ai.mjs`, `tools/mcp.mjs`), which run
  with the invoking user's file permissions and are not network services.

No secrets, credentials, API keys or `.env` files are used by the app.

## Scanners

| Check | Command | Result |
| --- | --- | --- |
| Secrets, working tree | `gitleaks dir .` (8.30.1) | 0 findings |
| Secrets, git history | `gitleaks git .` (8.30.1) | 0 findings in the 5 available commits (shallow clone) |
| Dependencies | `osv-scanner scan source -r .` (2.7.1) | No package sources found: the app has zero runtime dependencies |
| Dependency audit | `npm audit --omit=dev` | Not applicable: no `package.json` or lockfile |
| Static analysis | `semgrep scan --config auto .` | 2 warnings, both false positives on the inline data-URI favicon (“missing integrity”); no code findings |
| Dynamic scan | OWASP ZAP baseline | Not run: Docker is unavailable in this workspace and the preview origin requires owner sign-in |

## Findings

| # | Severity | Finding | Where | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | High | Prototype pollution: a nested clip patch containing `__proto__`, `constructor` or `prototype` could mutate `Object.prototype` through the deep merge. Reachable through `window.motionAI`, the CLI and MCP operation input. | `js/ai/ops.js` `merge()`, `js/project/doc.js` `updateClip()` | Reject the three unsafe keys before assignment; operations fail atomically. Regression tests assert the patch is refused and `Object.prototype` is unchanged. | Fixed |
| 2 | Medium | No Content Security Policy or referrer policy on either page. | `index.html`, `test.html` | Added a restrictive CSP (`script-src 'self'`, no objects, no base/form changes) and `strict-origin-when-cross-origin`. The existing inline style attribute requires `style-src 'unsafe-inline'`; no inline script is allowed. | Fixed |
| 3 | Medium | HSTS, `X-Content-Type-Options`, `Permissions-Policy` and `frame-ancestors` are response headers and cannot be set from a meta tag. The static host must supply them. | Hosting configuration | Add the recommended response headers below at the host/CDN. The app itself has no camera, microphone or geolocation use, so deny them. | Open — host configuration |
| 4 | Low | A project opened from an untrusted source can reference remote `https:` media; opening it makes the browser fetch those URLs, revealing the viewer's IP to that host. | `js/project/media.js`, renderer | Accepted by design: remote media is a supported feature and all processing stays client-side. Treat project JSON like any document from an untrusted source. No server-side request is made, so there is no SSRF. | Accepted |
| 5 | Low | Imported files and project JSON have no byte-size cap; a very large local file can exhaust memory or stall the tab. | `js/project/media.js`, `js/main.js` | Accepted for an offline single-user tool. There is no server or shared storage to exhaust. A future pass can add an explicit size warning. | Accepted |
| 6 | Informational | `window.motionAI` exposes document editing to any same-origin script. | `js/ai/bridge.js` | Accepted: a same-origin script that can call it could already edit the DOM and the document directly. It is not a cross-origin API. | Accepted |

No critical or high finding remains open.

## Manual abuse checks

- A clip text and project name containing `<img onerror>` and `<script>` were
  applied through the AI bridge. The payload rendered as literal canvas/timeline
  text: no image element, no script element and no handler ran. User text is
  inserted with `textContent`, not HTML.
- A clip patch containing `__proto__` was refused and `({}).polluted` stayed
  `undefined`.
- Opening malformed JSON leaves the current project intact (covered by the
  self-test and the existing load path).
- A generated WAV was imported and processed with denoise/EQ/fades; no script or
  network request left the page.
- The AI and MCP tools are local processes. They write only the output path the
  invoking user names; they do not listen on a network port.

## Deployment headers

If the host supports custom response headers, add:

```text
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' https: blob:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

The meta CSP already enforces the same policy in browsers that honour it;
`frame-ancestors` is the one directive that must come from a response header.

## Limits of this review

- The git clone is shallow (5 commits), so secret scanning covers the available
  history rather than the whole project history.
- No dependency audit was possible because the app intentionally has no
  dependencies; the local `npx ajv-cli` invocation is a development tool, not
  shipped code.
- ZAP was not run; the owner-authenticated preview cannot be scanned from this
  workspace.
- This is a point-in-time review of the code in this branch, not a penetration
  test of the hosting provider.

---

# RizzCut — security review (rebrand + phone shell)

Date: 22 November 2026
Scope: the RizzCut rename, logo, design system, phone shell (`js/ui/mobile.js`),
tutorial system (`js/ui/tour.js`), manifest and headers.

## Attack surface

Unchanged in kind: static files, no backend, no accounts, no payments. New code
adds (a) two UI modules that build DOM, (b) one localStorage value, (c) a web app
manifest, (d) static security headers.

## Scanners

| Step | Command | Result |
|---|---|---|
| Secrets (working tree) | `gitleaks dir . --redact` | no leaks found (1.23 GB scanned) |
| Secret patterns | `grep -rniE "(api_key\|secret\|token\|password\|bearer)\s*[:=]\s*['\"]…"` | none |
| Dependencies | no `package.json` | zero npm dependencies — nothing to audit |
| Static analysis | module parse gate `node tools/check.mjs` + manual read of the two new modules | 105 checks passed |
| Remote code | `grep -rn 'src="http\|href="http'` in shipped HTML | none |

## Findings

| # | Severity | Finding | Where | Fix | Status |
|---|---|---|---|---|---|
| 1 | Medium | CSP and frame/nosniff headers were only in a `<meta>` tag: `frame-ancestors`, HSTS and `X-Frame-Options` cannot be set from meta, so the app could be framed on hosts that do not add headers. | `index.html`, `_headers` | Added `_headers` (CSP incl. `frame-ancestors 'none'`, HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy) for static hosts; meta CSP kept as the fallback. | Fixed |
| 2 | Low | New UI builds markup with `innerHTML`. | `js/ui/mobile.js`, `js/ui/tour.js` | Every templated value is a static constant (step titles, tool labels); anything derived from state is written with `textContent`. No project or user text reaches `innerHTML`. | Verified |
| 3 | Low | `localStorage` stores tour state. | `js/ui/tour.js` | Only the flag `rizzcut.tour.v1 = "1"`. No identifiers, no project data. Wrapped in try/catch so private mode cannot break boot. | Accepted |
| 4 | Low | `connect-src`/`img-src`/`media-src` allow `https:` so a project can reference remote media. | `index.html`, `_headers` | Deliberate: projects may point at hosted media. The app holds no credentials, so there is nothing to exfiltrate; uploaded media stays as local blob URLs. | Accepted |
| 5 | Low | `window.rizzCut` (alias of the existing `motionAI`) can edit the document from any same-origin script. | `js/ai/bridge.js` | Same reasoning as finding 6 in the previous review: same-origin code can already edit the DOM. Not a cross-origin API, no `postMessage` listener. | Accepted |
| 6 | Info | Permissions are never requested; file access is user-initiated through `<input type="file">`. | `js/main.js` | No change — no camera, location, notification or payment API is used. | Verified |

## Not run (needs a deployment or docker)

- OWASP ZAP baseline scan and MDN Observatory on the deployed origin — to run
  after the preview is published; the `_headers` file supplies what they check.
- Real-device checks (notch, keyboard, tap feel) — need hardware, not a scanner.

No critical or high finding is open.
