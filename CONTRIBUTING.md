# Contributing to TypeQwerty

Thank you for your interest in contributing to **TypeQwerty**! Every bug report, feature suggestion, documentation improvement, and pull request is welcome.

## Development Setup

### Prerequisites
- **Node.js** >= 20
- **Python 3.9+** (only needed if regenerating offline dictionary shards or sound assets)

### Local Workflow

```bash
# 1. Install dependencies
npm install

# 2. Start local dev server
npm run dev

# 3. Run unit & integration tests
npm test

# 4. Run TypeScript check and production build
npm run build
```

### Optional Asset Scripts

```bash
# Rebuild offline dictionary & phrase shards under public/dict-index/
npm run build:dict

# Regenerate synthesized mechanical keyboard WAV assets under public/sounds/
npm run build:sounds
```

## Pull Request Guidelines

1. **Fork & Branch**: Create a descriptive feature or bugfix branch from `main` (e.g., `feat/custom-sound-pack` or `fix/phrase-space-wrap`).
2. **Keep Changes Focused**: One logical feature or bugfix per PR.
3. **Add Tests**: Add or update Vitest tests under `src/**/__tests__/` for business logic (matching, parsing, SRS scheduling, typing engine, platform helpers).
4. **Verify Before Opening PR**: Ensure both `npm test` and `npm run build` pass with zero errors.
5. **Commit Messages**: Prefer Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).

## Code of Conduct

Please be respectful, constructive, and welcoming in all issues, discussions, and pull requests.
