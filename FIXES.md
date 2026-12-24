# Fixes

## Bug 1: App crashes on start
- File: src/models/ServiceRequest.js
- Why it happened: The comma after the `priority` field was missing, so Node threw a SyntaxError while loading the model.
- Fix: Added the comma.

## Bug 2: Students can use administrator routes
- File: src/middleware/auth.js
- Why it happened: `requireAdmin` used `=` instead of `===`. This set every user's role to `admin`, so the check always passed.
- Fix: Compared the role with `===`, so students now get 403.

## Bug 3: A student can read another student's request
- File: src/routes/requests.js
- Why it happened: `GET /:id` had no ownership check, although PUT and DELETE did.
- Fix: Added the same `isOwnerOrAdmin` check, which returns 403 to other students.

## Bug 4: Requests can skip steps in the life cycle
- File: src/utils/workflow.js
- Why it happened: `canTransition` accepted any later status (`next > current`), so Submitted could go straight to Closed.
- Fix: Only the next status is accepted (`next === current + 1`).

## Bug 5: Statistics count closed requests as unresolved
- File: src/routes/requests.js (list of open statuses in src/utils/workflow.js)
- Why it happened: The query only excluded `Resolved`, so `Closed` requests were still counted.
- Fix: It now matches only the open statuses: Submitted, Assigned and In Progress.

## Bug 6: Password hash is sent to the client
- File: src/models/User.js
- Why it happened: Register, login and `/me` return the whole user document, which includes the hashed password.
- Fix: Added a `toJSON` transform to the schema that removes `password` from every response.

## Bug 7: Invalid ids return 500 and errors expose the stack trace
- File: src/middleware/errorHandler.js
- Why it happened: Mongoose errors have no HTTP status, so a bad id became 500, and the handler also sent `err.stack` to the client.
- Fix: Invalid ids and validation errors now return 400 and duplicate values 409. Only a message is sent, and a 500 hides the internal details.

## Warning: Duplicate schema index on email
- File: src/models/User.js
- Why it happened: `unique: true` on `email` already creates an index, and `userSchema.index()` declared the same one again.
- Fix: Removed the extra `userSchema.index()` line. Emails are still unique.
