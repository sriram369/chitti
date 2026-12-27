# Welcome page

Chitti opens this page the first time you start it. It takes about a minute, and you can skip any part of it. If you leave halfway, it comes back to the same step.

1. **Hello**: **Let's go** starts, **Skip setup** goes straight to the app.
2. **Connect**: Claude and Codex light up when they are ready. You need one.
3. **Projects**: Chitti can find what you have worked on. It only looks if you say yes.
4. **Hire**: Give your first agent a face, a name and a job. It says hello, and you land in its chat.

- To go through it again, open **Settings → About → Welcome page → Open**.
- To bring in more projects later, open **Settings → Projects → Import projects and their threads**.

For everything your own agents can do, see [Agents](./agents.md).

## Connect

Claude and Codex use the plan you already have, on this computer. A card with a check is ready. **Set up** on the other opens numbered steps, and only one agent is open at a time.

1. **Install**: Installs the official program with the vendor's own installer. **Show command** shows what runs. Skipped when it is already installed.
2. **Sign in**: Press **Open** to open the vendor's sign-in page. Nothing opens until you press it. On the same computer, the page finishes the sign-in by itself.

Codex can show a code instead: copy it, then enter it on the page that **Open** shows. On another device, Claude's page shows a code to paste back. **Other ways to sign in** lists other methods, such as an API key, and a terminal. **Cancel** stops the install or sign-in.

- **I use something else**: Antigravity, and every other agent Chitti works with. **Browse** opens the ACP Registry.
- **Older servers**: When the computer cannot install or sign in for you, the step opens a terminal with the command typed in.
- **Outdated agents**: **Update** opens the agent's page in **Settings → Providers**.
- **From a chat**: When an agent is not installed or not signed in, its banner offers **Set up**, which opens this step with that agent started.

## Projects and conversation import

Press **Yes, find them** to let Chitti read the folders where Claude Code, Codex, and Pi keep their history (turn on Pi under **I use something else** first). The checkbox above it also lets Chitti show how much of your plan you have used.

- Git repositories active in the last 30 days with at least three conversations are listed first and already checked, unless you added them before. Everything else is under them.
- Your home directory, temporary folders, and `Downloads` are never offered. To use your home directory, add it as a project first, for example with `chitti project add ~`.
- Codex chats kept in its scratch folder count toward their Codex project.
- Conversations active in the last 30 days are imported so you can continue them in Chitti.

### Import limits

Conversation import is best-effort:

- Keeps the first user prompt and the most recent visible user/assistant messages (up to 200 messages total), omitting tool activity and attachments.
- Skips malformed/empty sessions, files over 4 GiB, sessions over 32 MiB of kept text/metadata, or sessions with over 100,000 records.
- Each import pass reads up to 100 conversations and 4 GiB per project. Import the project again from **Settings → Projects** to continue importing a larger batch; already-imported conversations are skipped.
