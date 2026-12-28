# Daymark | Week 3 MERN task manager

The to-do assignment and image upload feature share one task manager. The Express API is included.

## Quick demo

Install Node.js 22.12+ or 24 LTS. Open a terminal in the extracted Week3 folder and run

    npm ci
    npm run demo

The first demo downloads a MongoDB binary and needs internet access. Visit http://localhost:3000 after the startup message. Demo accounts and tasks disappear when you stop the process with Ctrl+C.

## Persistent storage

Run a local MongoDB service or set MONGO_URI in a .env file for MongoDB Atlas. After npm ci, run npm start instead of the demo. Defaults are shown in .env.example. Set JWT_SECRET to a long random private value to keep sessions valid across restarts. Keep .env private.

## Walkthrough

1. Create an account with an email and a password of at least eight characters.
2. Add a task. Choose a PNG, JPEG or WebP up to 5 MB and 25 megapixels. Check the preview and save.
3. Edit the title or replace or remove the image. Reload to verify storage.
4. Mark a task complete and switch between All, Active and Completed. Delete a task and confirm.
5. Sign out and sign back in. A second account has its own list.

## Implementation

React Router protects the dashboard. React Context shares login state and Fetch sends the bearer token stored in session storage. Tokens expire after eight hours.

POST /api/register and /api/login accept JSON email and password. GET /api/tasks lists the current user's tasks. POST /api/tasks and PATCH /api/tasks/:id accept multipart title, image, done and remove fields or JSON for text and status changes. DELETE /api/tasks/:id removes a task. Multer receives uploads and Sharp converts them to WebP within 800 × 800 pixels for storage in MongoDB.

This project is intended for local coursework. For large collections, paginate the task list and serve images separately.

## Review and tests

This copy was reviewed for Gayathri V's Week 3 submission. See [docs/REVIEW.md](docs/REVIEW.md) for fixes, checks and limitations.

```bash
npm test
```

Tests start their own temporary MongoDB and do not use your configured database. Set JWT_SECRET to at least 32 bytes when using a persistent secret. Production mode requires it. Passwords are hashed, not reversibly encrypted. Existing login sessions from the original ZIP must sign in again after the token validation changes.

The API applies per-process limits of 30 authentication requests and 500 API requests per 15 minutes. Set up persistent MongoDB and production infrastructure separately; the GitHub repository is source code.

![Task dashboard](docs/dashboard-desktop.png)
