# Outside agents

Connect external agents (Claude Code or Codex in your terminal, or any MCP client that supports OAuth) to your Chitti environment over MCP to read projects/threads, launch and message threads, and monitor events.

## Get the MCP URL

- **This computer**: Copy **MCP URL** in **Settings → Sharing & access**.
- **A saved remote environment**: Open its menu in **Settings → Environments** and choose **Copy MCP URL**.
- **A headless host**: Run `chitti mcp url` on it. Add `--json` for structured output.

The address looks like `https://<environment-address>/mcp`. Signing in needs `https://` or `localhost`. Plain `http://` LAN and Tailscale addresses do not work. To get an `https://` address, turn on [Tailscale HTTPS](./remote-access.md#tailscale-https).

A cloud assistant, such as ChatGPT or Claude on the web, can only reach an address that is open to the internet. Chitti does not provide one. Tailscale HTTPS is reachable only from your own tailnet.

To reach other machines through the same connection, [link them](./remote-access.md#link-another-environment).

### Add it to your agent

- **Claude Code**:
  ```sh
  claude mcp add --transport http chitti https://<environment-address>/mcp
  claude mcp login chitti   # add --no-browser on headless hosts
  ```
- **Codex**:
  ```sh
  codex mcp add chitti --url https://<environment-address>/mcp
  codex mcp login chitti    # add --no-browser on headless hosts
  ```
- **Other OAuth MCP clients**: Add a custom remote MCP server that points to `https://<environment-address>/mcp` with **OAuth** authentication. No client ID or secret is needed.

## Approve access and permissions

The first time an outside agent connects, approve its sign-in page (with an already-authorized browser, or a one-time pairing code from **Settings → Sharing & access** / `chitti auth pairing create`).

- **Read only**: Inspect projects, threads, providers, and models.
- **Supervised → Full access**: Also launch, message, and stop threads up to the granted permission mode. Managing [workflow runs](./workflows.md) or using approval-skipping agent modes requires **Full access** (or your policy's maximum mode).
- Sign-ins last **30 days**; revoke anytime in **Settings → Sharing & access**.

## Available tools and limits

Tools that act as a running Chitti thread (`delegate_task`, `create_threads`, `request_secret`, `html_render`, `preview_*`, `device_*`, `chitti_worktree_handoff`) only work for agents running **inside** Chitti.

- Use `chitti_thread_launch` + `chitti_thread_wait` / `chitti_thread_read` to run and follow work.
- If a launch reply is lost, call `chitti_thread_list` from the same session with the original `clientRequestId`, project and environment. Use `allProjects: true` for Scratch. An empty list can mean the launch is still in flight. Retrying `chitti_thread_launch` can start work if the first request never arrived.
- Pass `projectId` or `threadId` explicitly (or `allProjects: true` on `chitti_thread_list`).
- **MCP Events (`io.modelcontextprotocol/events`)**: Bots can poll, stream, or subscribe via HTTPS webhooks (up to 1-hour leases; latest 1,000 milestones buffered in memory) for turn, approval, PR watch, and workflow events. For local webhook testing, set `CHITTI_MCP_WEBHOOK_ALLOWED_HOSTS=localhost,127.0.0.1` on the server.

## Host scripts (`chitti thread`)

On the server machine itself, drive threads directly without OAuth:

```sh
id=$(chitti thread start . "Find why the tests are slow")
chitti thread send "$id" "Now fix it" --wait
chitti thread send "$id" "Start over: review the diff" --fresh
chitti thread show "$id"
chitti thread configure "$id" --provider codex --model gpt-5.5
chitti thread settle "$id"
chitti thread list
```

- Pass `--worktree <base-branch>`, `--title` / `--generate-title`, `--provider <id> --model <slug>`, `--option id=value` (e.g. `reasoningEffort=high` for Codex, `effort=high` for Claude), or `-` to read the prompt from stdin.
- `--wait` prints the reply and exits `1` on failure/stop or `2` when waiting for user input. Add `--json` for structured output including the thread ID.
- `chitti thread configure` prints a thread's provider and model. With `--provider` and `--model` (and `--option`), it saves them right away, as the `chitti_thread_configure` tool does. A running turn keeps its model, and the next turn uses the new one. A running turn blocks a provider change.
- To start a fresh provider session in the same thread, pass `--fresh` to `chitti thread send`. The composer's `/clear` does not work here: `chitti thread send` passes it to the provider as ordinary message text.
- `chitti thread list` shows a thread that asked a question as `needs input`. `chitti thread send` answers that question instead of queuing a new turn. With `--fresh` it exits with an error until the question is answered.
- `chitti thread settle` moves a finished thread out of the active list, as Settle does in the app. A new message brings it back, or run `chitti thread unsettle`.
- `chitti thread show --json` gives each message `createdBy` (`user`, `agent`, or `system`), `creationSource`, and `senderThreadId`. `creationSource` records how the message reached the thread (`web`, `mcp`, `provider`, or `server`). Messages sent from the composer use `web`, in the desktop app too. `mcp` covers sends from another thread, an outside agent, or a `chitti thread` command. A person's answer to an agent's question can have `creationSource` set to `server`. A `null` `createdBy` or `creationSource` means that detail is unknown. A `null` `senderThreadId` means no thread on this machine is recorded as the sender. A sender on a linked machine is not shown.
