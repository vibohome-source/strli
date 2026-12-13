# Troubleshooting guide

This guide provides solutions to common issues and debugging tips, including
topics on:

- Authentication or login errors
- Frequently asked questions (FAQs)
- Debugging tips
- Existing GitHub Issues similar to yours or creating new Issues

## Authentication or provider configuration errors

- **Error: No model configured or `401 Unauthorized` from provider**

  - **Cause:** `~/.config/strli/model.json` has no active provider profile, the
    endpoint URL is unreachable, or the API key env var (`STRLI_API_KEY` /
    `OPENAI_API_KEY`) is missing or expired.
  - **Solution:** Run `strli models --help` or type `/auth` in an active session
    to configure or update your endpoint and credentials.

- **Error: `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` or
  `unable to get local issuer certificate`**
  - **Cause:** You may be on a corporate network with a firewall that intercepts
    and inspects SSL/TLS traffic. This often requires a custom root CA
    certificate to be trusted by Node.js.
  - **Solution:** First try setting `NODE_USE_SYSTEM_CA`; if that does not
    resolve the issue, set `NODE_EXTRA_CA_CERTS`.
    - Set the `NODE_USE_SYSTEM_CA=1` environment variable to tell Node.js to use
      the operating system's native certificate store (where corporate
      certificates are typically already installed).
      - Example: `export NODE_USE_SYSTEM_CA=1` (Windows PowerShell:
        `$env:NODE_USE_SYSTEM_CA=1`)
    - Set the `NODE_EXTRA_CA_CERTS` environment variable to the absolute path of
      your corporate root CA certificate file.
      - Example: `export NODE_EXTRA_CA_CERTS=/path/to/your/corporate-ca.crt`
        (Windows PowerShell:
        `$env:NODE_EXTRA_CA_CERTS="C:\path\to\your\corporate-ca.crt"`)

## Common error messages and solutions

- **Error: `EADDRINUSE` (Address already in use) when starting an MCP server.**

  - **Cause:** Another process is already using the port that the MCP server is
    trying to bind to.
  - **Solution:** Either stop the other process that is using the port or
    configure the MCP server to use a different port.

- **Error: Command not found (when attempting to run Strli Agent with
  `strli`).**

  - **Cause:** Strli Agent is not correctly installed or it is not in your
    system's `PATH`.
  - **Solution:** Update Strli Agent via
    `apt update && apt upgrade strli-agent-cli` (on Debian/strliOS) or rebuild
    from your source checkout with `npm run build`.

- **Error: `MODULE_NOT_FOUND` or import errors.**

  - **Cause:** Dependencies are not installed correctly, or the project hasn't
    been built.
  - **Solution:**
    1.  Run `npm install` to ensure all dependencies are present.
    2.  Run `npm run build` to compile the project.
    3.  Verify that the build completed successfully with `npm run start`.

- **Error: "Operation not permitted", "Permission denied", or similar.**

  - **Cause:** When sandboxing is enabled, Strli Agent may attempt operations
    that are restricted by your sandbox configuration, such as writing outside
    the project directory or system temp directory.
  - **Solution:** Refer to the [Configuration: Sandboxing](../cli/sandbox.md)
    documentation for more information, including how to customize your sandbox
    configuration.

- **Strli Agent is not running in interactive mode in "CI" environments**

  - **Issue:** Strli Agent does not enter interactive mode (no prompt appears)
    if an environment variable starting with `CI_` (for example, `CI_TOKEN`) is
    set. This is because the `is-in-ci` package, used by the underlying UI
    framework, detects these variables and assumes a non-interactive CI
    environment.
  - **Cause:** The `is-in-ci` package checks for the presence of `CI`,
    `CONTINUOUS_INTEGRATION`, or any environment variable with a `CI_` prefix.
    When any of these are found, it signals that the environment is
    non-interactive, which prevents Strli Agent from starting in its interactive
    mode.
  - **Solution:** If the `CI_` prefixed variable is not needed for the CLI to
    function, you can temporarily unset it for the command. For example,
    `env -u CI_TOKEN strli`

- **DEBUG mode not working from project .env file**

  - **Issue:** Setting `DEBUG=true` in a project's `.env` file doesn't enable
    debug mode for strli-agent.
  - **Cause:** The `DEBUG` and `DEBUG_MODE` variables are automatically excluded
    from project `.env` files to prevent interference with strli-agent behavior.
  - **Solution:** Use a `.strli/.env` file instead, or configure the
    `advanced.excludedEnvVars` setting in your `settings.json` to exclude fewer
    variables.

- **Warning: `npm WARN deprecated node-domexception@1.0.0` or
  `npm WARN deprecated glob` during install/update**
  - **Issue:** When installing or updating Strli Agent globally via
    `npm install -g strli-agent-cli` or `npm update -g strli-agent-cli`, you
    might see deprecation warnings regarding `node-domexception` or old versions
    of `glob`.
  - **Cause:** These warnings occur because some transitive dependencies rely on
    older package versions. Since Strli Agent requires Node.js 20 or higher,
    native platform features are used, making these warnings purely
    informational.
  - **Solution:** These warnings are harmless and can be safely ignored. Your
    installation or update will complete successfully and function properly
    without any action required.

## Exit codes

Strli Agent uses specific exit codes to indicate the reason for termination.
This is especially useful for scripting and automation.

| Exit Code | Error Type                 | Description                                                                                         |
| --------- | -------------------------- | --------------------------------------------------------------------------------------------------- |
| 41        | `FatalAuthenticationError` | An error occurred during the authentication process.                                                |
| 42        | `FatalInputError`          | Invalid or missing input was provided to the CLI. (non-interactive mode only)                       |
| 44        | `FatalSandboxError`        | An error occurred with the sandboxing environment (for example, Docker, Podman, or Seatbelt).       |
| 52        | `FatalConfigError`         | A configuration file (`settings.json`) is invalid or contains errors.                               |
| 53        | `FatalTurnLimitedError`    | The maximum number of conversational turns for the session was reached. (non-interactive mode only) |

## Debugging tips

- **CLI debugging:**

  - Use the `--debug` flag for more detailed output. In interactive mode, press
    F12 to view the debug console.
  - Check the CLI logs, often found in a user-specific configuration or cache
    directory.

- **Core debugging:**

  - Check the server console output for error messages or stack traces.
  - Increase log verbosity if configurable. For example, set the `DEBUG_MODE`
    environment variable to `true` or `1`.
  - Use Node.js debugging tools (for example, `node --inspect`) if you need to
    step through server-side code.

- **Tool issues:**

  - If a specific tool is failing, try to isolate the issue by running the
    simplest possible version of the command or operation the tool performs.
  - For `run_shell_command`, check that the command works directly in your shell
    first.
  - For _file system tools_, verify that paths are correct and check the
    permissions.

- **Pre-flight checks:**
  - Always run `npm run preflight` before committing code. This can catch many
    common issues related to formatting, linting, and type errors.
