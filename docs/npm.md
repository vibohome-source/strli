# Package overview

This monorepo contains the CLI and core workspace packages:

## CLI package (`packages/cli`)

This is the main package for Strli Agent. It is responsible for the user
interface, command parsing, and all other user-facing functionality.

When built for distribution, it is bundled via `npm run bundle` into
`bundle/strli.js`, including the core engine and bundled assets.

## Core package (`packages/core`)

This package contains the core logic for communicating with configured
OpenAI-compatible model providers, executing tools, and managing local caches
and session storage.

It is compiled to `packages/core/dist` before bundling.

## NPM workspaces

This project uses
[NPM Workspaces](https://docs.npmjs.com/cli/v10/using-npm/workspaces) to manage
the packages within this monorepo. This simplifies development by allowing us to
manage dependencies and run scripts across multiple packages from the root of
the project.

### How it works

The root `package.json` file defines the workspaces for this project:

```json
{
  "workspaces": ["packages/*"]
}
```

This tells NPM that any folder inside the `packages` directory is a separate
package that should be managed as part of the workspace.

### Benefits of workspaces

- **Simplified dependency management**: Running `npm install` from the root of
  the project will install all dependencies for all packages in the workspace
  and link them together. This means you don't need to run `npm install` in each
  package's directory.
- **Automatic linking**: Packages within the workspace can depend on each other.
  When you run `npm install`, NPM will automatically create symlinks between the
  packages. This means that when you make changes to one package, the changes
  are immediately available to other packages that depend on it.
- **Simplified script execution**: You can run scripts in any package from the
  root of the project using the `--workspace` flag. For example, to run the
  `build` script in the `cli` package, you can run
  `npm run build --workspace strli-agent-cli`.
