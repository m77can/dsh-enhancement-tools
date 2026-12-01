# DSH enhancement tools

A collection of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) enhancement
plugins. Each directory under `packages/` is one installable DSH bundle and is independent of the
others: a plugin can add a UI control, a tool, a command, a prompt section, an MCP connection, or
anything else the Harness exposes.

```
packages/
  <plugin-name>/
    package.json        # dsh.bundle.patch + dsh.client + files
    cordis.patch.yml    # loader rows this bundle inserts
    index.js            # Host half
    client.js           # Web UI half (plain JS, execute via new Function in the page)
    locale/{en,zh}.json # display metadata for the Plugins page
    icon.svg
    test/*.test.mjs
scripts/
  check.mjs             # manifest + syntax check for every package
  test.mjs              # runs every package's test/*.test.mjs
```

## Install

A plugin is installed from a packed tarball, the same way other profile plugins are. `link:`
installs work for quick iteration, but the profile then points at this checkout instead of a
versioned artifact.

```bash
pnpm run check
pnpm run test
(cd packages/<plugin-name> && pnpm pack --pack-destination ../../dist)
```

Then, in a Harness session, install the tarball by its absolute path (`plugin_manager`
`install_bundle`), replacing the previous version if one is installed. Replacing an installed
package needs a Harness restart to load the new JavaScript generation; the slot registration can
stay live while the page still runs the old bundle.

## Adding a plugin

1. Copy `packages/git-branch` to `packages/<plugin-name>` and rename the package, the patch row,
   and the slot ids.
2. Run `pnpm run check` and `pnpm run test`.
3. Pack and install it.

## Packages

### `git-branch`

Shows the session workspace's current git branch in the composer dock strip and switches or creates
branches from a picker. Hidden when the workspace has no git repository.

- Read and switch both go through the Host's `/git-branch` command, because a static bundle's Web
  half cannot call the Host directly. The client drives it with `ctx.remote.commands.execute`.
- The command payload is the branch state: `{ status: { current, local[], remote[] } | null }`.
  `local` includes the current branch; refs are read as full names so a local branch named like a
  remote (`origin`) keeps its namespace. An unborn HEAD (no commit yet) still reports its branch.
- The dock watches `.git/HEAD` through `workspaceFiles.changes`, so a switch made in a terminal
  updates the strip without polling. Each read is a logged command execution, so there is no timer;
  window focus and visibility also refresh.
- The command's own chat row renders nothing (`conversation.chat.commandview`), so switching leaves
  no echo in the conversation.
