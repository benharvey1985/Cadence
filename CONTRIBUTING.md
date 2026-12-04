<!-- generated-by: gsd-doc-writer -->

# Contributing to Cadence

Thank you for your interest in contributing to Cadence. Cadence is a self-hosted running training platform that helps runners design training plans, log workouts, track progress, and connect with clubs -- all without subscriptions, ads, or tracking.

This document describes how to contribute to the project, from reporting issues to submitting pull requests. Please read it before making your first contribution.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [How to Contribute](#how-to-contribute)
- [Development Workflow](#development-workflow)
- [Pull Request Process](#pull-request-process)
- [Coding Standards](#coding-standards)
- [Testing Requirements](#testing-requirements)
- [Review Process](#review-process)

## Code of Conduct

This project does not yet have a formal Code of Conduct. All contributors are expected to treat each other with respect and professionalism. Harassment, personal attacks, or other inappropriate behavior will not be tolerated.

A Code of Conduct will be adopted before the project reaches its first stable release.

## Getting Started

### Prerequisites

- **Node.js** >= 22 (see `.nvmrc` or `.node-version` if present)
- **Docker** and **Docker Compose** (recommended for local development)
- **PostgreSQL 17** (if running without Docker)

### Setup

1. Fork the repository and clone your fork:

   ```bash
   git clone https://github.com/benharvey1985/Cadence.git
   cd Cadence
   ```

2. Install dependencies:

   ```bash
   npm ci
   ```

3. Copy the environment template and customize:

   ```bash
   cp .env.example .env
   ```

4. Start the development services:

   ```bash
   docker compose up -d
   ```

5. Run database migrations:

   ```bash
   npm run db:migrate
   ```

6. Start the backend in development mode:

   ```bash
   npm run dev
   ```

The API server will start at `http://localhost:3000`.

For detailed development instructions, see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) and [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md).

## How to Contribute

### Reporting Bugs

Open the [bug report form](https://github.com/benharvey1985/Cadence/issues/new?template=bug_report.yml). The form asks for the smallest reproduction, the Cadence version or commit, the deployment, the browser or device, and any redacted logs. That is the minimum needed to reproduce a self-hosted problem.

Do not paste passwords, JWT secrets, database URLs, cookies, backups or another user's data. If you think you found a security vulnerability, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

### Requesting Features

Open the [feature request form](https://github.com/benharvey1985/Cadence/issues/new?template=feature_request.yml). Start from the training or operator problem, describe the smallest solution that would help, and pick the area. Requests are reviewed on fit with the self-hosted, privacy-first scope -- not on how many hosted products already have the feature.

### Issue Categories

The issue forms apply a type label and `needs-triage` automatically. Maintainers add area labels and move the issue through triage. Keep one type label per issue so searches stay meaningful.

| Label | Meaning |
| --- | --- |
| `bug` | Something is broken or behaves differently from the docs. |
| `enhancement` | A new capability or a change to existing behavior. |
| `question` | Usage or setup question that does not fit the forms. |
| `documentation` | Docs are missing, wrong or unclear. |
| `security` | Non-sensitive hardening work; vulnerabilities go through SECURITY.md. |
| `needs-triage` | Waiting for a maintainer's first review. |
| `confirmed-bug` | Reproduced by a maintainer. |
| `approved-enhancement` / `approved-feature` | Accepted and ready for a contributor. |
| `good first issue` / `help wanted` | Suitable for a first contribution or open for help. |

Area labels are `frontend`, `backend`, `mobile`, `auth`, `api`, `plans`, `sync` and `deployment`, plus `security` when the issue is about hardening.

### Submitting Changes

All changes should be submitted as pull requests. See the sections below for the workflow and standards.

## Development Workflow

### Branch Conventions

- The default branch is `main`.
- Branch names should follow a convention that includes the type and a short description:

  ```
  feat/add-workout-metrics
  fix/calendar-alignment
  docs/update-api-endpoints
  chore/upgrade-dependencies
  ```

- Use lowercase and hyphens to separate words.

### Commit Messages

This project uses conventional commit format. Commit messages should follow this structure:

```
<type>(<scope>): <description>
```

Types include:

- `feat` -- a new feature
- `fix` -- a bug fix
- `test` -- adding or updating tests
- `docs` -- documentation changes
- `chore` -- maintenance, dependency updates, tooling
- `refactor` -- code restructuring without functional change

Scopes include:

- `auth` -- authentication and authorization
- `plans` -- training plans
- `workouts` -- workout logging
- `social` -- clubs, friends, feed, messaging
- `sync` -- offline sync
- `admin` -- admin panel
- `web` -- web frontend
- `mobile` -- mobile app
- `backend` -- general backend changes

Examples:

```
feat(auth): add refresh token rotation
fix(plans): correct week calculation for leap years
test(social): add integration tests for club invites
docs(backend): document rate limiting middleware
```

### Running Checks Before Committing

Before submitting a pull request, run the following checks:

```bash
# TypeScript type checking
npm run typecheck

# Run all tests
npm test

# Run tests in watch mode during development
npm run test:watch
```

Each of these commands must pass. Commits that break `main` will be rejected in CI.

## Pull Request Process

1. **Create a feature branch** from `main`. Use the branch naming convention described above.

2. **Make your changes** following the coding standards and testing requirements below.

3. **Keep pull requests focused.** A single PR should address one concern -- a feature, a bug fix, or a documentation improvement. Large changes should be broken into multiple smaller PRs.

4. **Write a descriptive pull request title and description.** The title should summarize the change. The description should include:

   - What this PR does.
   - Why this change is needed.
   - How it was tested.
   - Any caveats or notable design decisions.
   - Links to related issues, if any.

5. **Ensure all CI checks pass.** The CI workflow (`.github/workflows/ci.yml`) runs on every pull request to `main` and executes:

   - `npm ci` (clean install)
   - `npm run typecheck -w packages/backend` (TypeScript compilation check)
   - `npm run test -w packages/backend` (full test suite)

6. **Request a review** from a maintainer. At least one approval is required before merging.

7. **Squash and merge** when the PR is approved and CI passes. The commit message should follow the conventional commit format.

## Coding Standards

### TypeScript

- The root `tsconfig.json` enables **strict mode** (`"strict": true`). All code must compile without errors under strict type checking.
- Avoid `any` where possible. Use `unknown` and type narrowing when the type is not known at compile time.
- Prefer `const` over `let`. Avoid `var`.
- Use explicit return types on function and method signatures.

### Linting and Formatting

A linter configuration (ESLint or Biome) will be established before the first stable release. Until then:

- Write clean, readable code.
- Follow the existing style in the file you are editing.
- Use consistent indentation (2 spaces, no tabs).
- Remove unused imports and variables.

### Imports

- Use ES module syntax (`import` / `export`). The backend uses `"type": "module"`.
- Prefer named exports over default exports.
- Organize imports: external dependencies first, then internal modules, separated by a blank line.

### Error Handling

- Use the application's structured error handling. Controllers should call services and pass results to the response formatter. Errors are handled by the global error handler middleware.
- Do not silently catch and suppress errors. If an error is expected, handle it explicitly and log it.

### API Routes

- All API routes are mounted under the `/api` prefix.
- Route files are organized by domain in `packages/backend/src/routes/`.
- New routes should follow the existing pattern: define a validation schema, call a controller method, and return a formatted JSON response.

## Testing Requirements

### Framework

Tests use **Vitest** configured in `packages/backend/vitest.config.ts`. Global test utilities are in `packages/backend/src/tests/setup.ts`.

### Running Tests

```bash
# Run the full test suite
npm test

# Run tests in watch mode
npm run test:watch

# Run a single test file
npx vitest run src/tests/auth.test.ts
```

### Writing Tests

- Test files are located in `packages/backend/src/tests/` and use the `.test.ts` extension.
- New endpoints must include integration tests that cover:
  - Happy path (200/201 responses with valid payloads).
  - Validation errors (400 responses with malformed payloads).
  - Authentication failures (401 responses for protected routes).
  - Authorization failures (403 responses for role-restricted routes).
- Tests use dynamic HTTP servers created with `createServer(app)` and listen on a random port. See existing tests (`auth.test.ts`, `plan.test.ts`) for the pattern.
- Services are mocked using `vi.mock()` with `vi.hoisted()` factory functions.

### Test File Naming

Test files are named after the domain they cover:

```
src/tests/auth.test.ts
src/tests/plan.test.ts
src/tests/workout-log.test.ts
src/tests/social.test.ts
src/tests/admin.test.ts
```

## Review Process

1. A maintainer will review your pull request within a few days.
2. Reviewers will check:
   - Does the code compile and pass all tests?
   - Does the code follow the project's coding standards?
   - Are there sufficient tests for the changes?
   - Is the change properly scoped and documented?
3. If changes are requested, address them in new commits on the same branch. Do not squash or rebase until the review is complete -- this makes it easier for reviewers to see what changed.
4. Once the PR is approved, a maintainer will merge it.

## Questions?

If you have questions about the contribution process, open a GitHub Discussion or ping a maintainer on the issue tracker.

Thank you for contributing to Cadence.
