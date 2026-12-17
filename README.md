# DevFlow AI

A pull request reviewer for GitHub. You paste a PR link, and it works out **which functions changed, who calls them, and what could break**. If you add an AI provider API key, it also asks an LLM for review findings, but every finding is checked against the real source code before it is shown.

[![CI](https://github.com/Janani0708/DevFlow-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/Janani0708/DevFlow-AI/actions)

**Live demo:** https://devflow-ai-6go2.onrender.com/ (free hosting, so the first load can take about a minute; AI findings are turned off on the public demo)

![DevFlow AI dashboard](docs/Screenshot.png)

![DevFlow AI impact analysis](docs/Impact.png)


> Personal project (JavaScript only for now). It is not a replacement for tests, CI or a human reviewer.

## Why I built it

When I looked at AI code review tools, most of them just paste the diff into a model. The model then has no idea who calls the changed function, so it guesses, and sometimes it makes up bugs. I wanted to see if giving the model real context (callers, call sites) and then **rejecting anything it can't back up with a quote from the code** would give more trustworthy output.

## How it works

1. Fetch the PR metadata, changed files and head commit from the GitHub API.
2. Parse each file's diff to get the line numbers of added lines.
3. Parse the file with **Tree-sitter** and find which functions contain those lines.
4. Scan the repo at the PR's head commit, resolve local imports (`import` / `require`) and build a call graph.
5. Walk the graph backwards to find direct and indirect callers of each changed function.
6. Pick the most relevant functions within a token budget and (if a key is set) send them to the LLM.
7. Verify every finding: the file must exist, the line must be valid, and the quoted evidence must really appear in that source at that line. Otherwise it is rejected.

```text
Browser dashboard
      | POST /api/pr/review
      v
Express API ---- GitHub REST API
      |
      v
reviewService
      |- parseDiff                      added / deleted line numbers
      |- parseFunctions                 Tree-sitter function boundaries
      |- analyzeRepositoryDependencies  import resolution + call graph
      |- buildReviewContext             relevant code within a token budget
      |- llmService                     optional AI review (JSON output)
      '- verifyFindings                 reject findings without real evidence
```

Without an API key everything except step 6 still runs, and the dashboard says AI review is off instead of faking a result.

## Tech stack

Node.js 20, Express 5, Tree-sitter (`tree-sitter-javascript`), GitHub REST API, any OpenAI-compatible chat API, plain HTML/CSS/JS frontend, Node's built-in test runner.

## Run it locally

```bash
npm install
cp .env.example .env     # on Windows: Copy-Item .env.example .env
npm run dev
```

Open http://localhost:5000 and paste a PR URL like `https://github.com/owner/repo/pull/123`.

- **GitHub token (optional):** public repos work without one, but you will hit the rate limit quickly. Use a fine-grained read-only token (Contents + Pull requests) in `GITHUB_TOKEN`.
- **AI findings (optional):** set `OPENAI_API_KEY`. Default model is `gpt-4.1-mini` (`OPENAI_MODEL` to change it). Selected code is sent to the provider, so only use repos you are allowed to share.

You can also run it from the terminal: `npm run review -- <pr-url>` prints the JSON report.

### Using Google Gemini (free tier) instead of OpenAI

Any OpenAI-compatible endpoint works. In `.env` set:

```env
OPENAI_API_KEY=<your Gemini key>
OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
OPENAI_MODEL=<model name from Google AI Studio>
```

## API

| Method | Route | What it returns |
|---|---|---|
| GET | `/api/health` | service status, whether an AI key is set |
| GET | `/api/pr?url=...` | PR metadata |
| GET | `/api/pr/files?url=...` | changed files with parsed diff lines |
| POST | `/api/pr/review` | full report: changed functions, impact, findings, limitations |

`POST /api/pr/review` takes `{ "url": "https://github.com/owner/repo/pull/123" }` and is rate limited per IP.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `5000` | HTTP port |
| `GITHUB_TOKEN` | empty | GitHub API token |
| `GITHUB_TIMEOUT_MS` | `15000` | GitHub request timeout |
| `OPENAI_API_KEY` | empty | Turns on AI findings |
| `OPENAI_MODEL` | `gpt-4.1-mini` | Model name |
| `OPENAI_BASE_URL` | OpenAI | Any compatible endpoint |
| `LLM_TIMEOUT_MS` | `45000` | AI request timeout |
| `MAX_REPOSITORY_FILES` | `150` | Max JS files scanned |
| `MAX_CHANGED_FUNCTIONS` | `20` | Max changed functions per review |
| `MAX_CONTEXT_FUNCTIONS` | `12` | Functions sent as context |
| `MAX_CONTEXT_TOKENS` | `6000` | Rough token budget for context |
| `REVIEW_RATE_LIMIT_WINDOW_MS` | `600000` | Rate limit window |
| `REVIEW_RATE_LIMIT_MAX` | `10` | Reviews per IP per window |

## Tests

```bash
npm test            # unit + HTTP tests (node:test)
npm run test:legacy # my earlier milestone scripts, run against local fixtures
npm run check       # both (this is what CI runs)
```

The GitHub pipeline is tested with mocked responses and the AI call is tested against mocked provider output. I have not benchmarked the AI findings on a large set of real PRs yet.

I also ran it end-to-end on a demo PR where `price * quantity` was changed to `price + quantity`. DevFlow flagged it, traced the callers (`generateBill`, `displayBill`), and the finding passed evidence verification (see screenshots above).

## Limitations

- Only JavaScript / JSX / MJS / CJS. No TypeScript yet.
- Import resolution handles relative imports only, and finds `import` / `require` lines with regex, so unusual syntax can be missed. Unresolved imports are listed in the report instead of being hidden.
- Tree-sitter only understands syntax, not runtime behaviour. Dynamic calls, callbacks passed to libraries and dependency injection are invisible to the call graph.
- Large repos are cut off at `MAX_REPOSITORY_FILES`, and GitHub does not send patches for binary or huge files. Both cases show up as warnings in the report.
- Verification checks that the quoted evidence exists in the code. It cannot prove the model's claim about it is correct.
- It never runs the PR's code.

## Security notes

- Secrets live in `.env`, which is git-ignored.
- Repository code is treated as untrusted input in the prompt, so instructions hidden in code comments should be ignored by the model.
- The API has a request size limit, a per-IP rate limit and basic security headers, but there is no authentication, so don't expose it publicly as is.

## What I want to add next

- [ ] TypeScript / TSX support
- [ ] GitHub App + webhooks so reviews run automatically on new PRs
- [ ] Save review history (database)
- [ ] Post findings back as PR comments / GitHub Checks
- [ ] Measure false positives on a set of real PRs

## License

MIT, see [LICENSE](LICENSE).
