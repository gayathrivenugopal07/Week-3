# Week 3 review

Reviewed the supplied Daymark project for Gayathri V. The uploaded ZIP contains source code and a README, but no separate internship brief. Validation therefore covers the supplied application's documented behavior, rather than a full assignment rubric.

## Fixes

- Recover safely from malformed or unavailable browser session storage.
- Validate task field types and reject unknown fields rather than silently converting values.
- Validate task IDs and return 404 when deleting a missing or inaccessible task.
- Require the Bearer token format and verify an explicit JWT algorithm, issuer and audience.
- Reject tokens for accounts that no longer exist.
- Check configured signing-secret length and require a stable secret in production mode.
- Add authentication/API rate limits and standard response security headers.
- Add browser image size/type checks while retaining server-side image decoding, format, size and pixel checks.
- Disable duplicate authentication submissions and add visible keyboard focus styles.
- Add .gitignore, reproducible API tests and shutdown handling; preserve the original app design and route names.

## Verification

- `npm ci` and `npm run build`: passed.
- `npm test`: 10 tests passed against a real temporary MongoDB 7.0.24 process.
- API checks cover registration/login, bcrypt hashes, duplicate accounts, credential validation, invalid/expired tokens, task CRUD, image resizing/replacement/removal, fake/unsupported/oversized images, excessive pixel counts, multiple uploads, per-user isolation, invalid IDs/fields, deleted accounts and malformed/oversized JSON.
- Chromium/Playwright browser checks passed: corrupted-session recovery, registration/login/logout, protected dashboard, image preview/upload, title editing, completion and filters, reload persistence, image removal and confirmed deletion. No JavaScript page errors occurred.
- No horizontal overflow at 375, 768 or 1440 pixels. Desktop/mobile screenshots were visually checked.

## Limits

This remains a local coursework app. Demo data resets on shutdown. Configure your own persistent MongoDB URI and JWT_SECRET for persistent usage. JWT sign-out clears the local session but does not revoke an already-issued token. Browser sessionStorage can be read by scripts running on the same origin; production security work should consider the deployment and authentication architecture. The task list is unpaginated and includes encoded images, as documented by the original author. Rate limits use process memory. Windows START.bat was inspected but could not be executed in this Linux environment. No hosted website is created by uploading source to GitHub.
