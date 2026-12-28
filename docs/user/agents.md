# Agents

An agent is a named helper with one job, its own instructions and its own chat. Make one for each kind of work you hand off, for example a researcher, a reviewer or someone who writes release notes.

An agent does its work through a provider you already use, such as Claude or Codex. Sign in to one first ([Providers](./install.md#providers)).

## Make an agent

Open **Agents** in the icon rail on the left, then press **New agent** (or **+** above the list).

| Field                       | What it is                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------- |
| **Name**                    | What you call it, up to 40 characters. Two agents on your list cannot share a name. |
| **Designation**             | Its role, up to 60 characters, such as "Researcher". It shows under the name.       |
| **Face**                    | Its picture. Choose a head, eyes and a color. You cannot upload a picture.          |
| **What it does (optional)** | A few sentences about the job. They go into the agent's first instructions.         |
| **Model**                   | The provider and model it uses. You can switch later in the chat.                   |

Press **Create agent**. Its chat opens, ready for your first message.

You can also ask an agent: "Hire a marketing agent called Mike." The new agent appears in your list right away, uses the same model as the agent you asked, and says hello in its own chat. Agents can rename and archive each other, change instructions, and set up a [meeting room](./meeting-rooms.md) or change who is in it the same way, when you ask.

If the dialog says **No model is ready**, sign in to Claude or Codex in **Settings → Providers** and try again.

## Chat with an agent

Each agent has one chat, and it stays the same chat over time. Pick an agent in the list to open it. The list shows the last message, and marks an agent that is working, has a new reply or needs an answer from you.

To use another provider or model, change it in the chat's model picker. The conversation goes along. How much the agent may do without asking is set in the chat too. See [Permission modes](./permission-modes.md).

To talk to several agents at once, make a [meeting room](./meeting-rooms.md). To let one keep track of customers, ask it to suggest changes in the [CRM](./crm.md). To let one write email drafts, open an account to agents in [Email](./email.md).

## Change an agent

Point at the agent in the list, open **⋯** and choose **Edit agent**. You can also right-click the agent, or click its name at the top of its chat.

You can change the name, designation, face and instructions. Press **Save changes** when you are done.

## Instructions and AGENTS.md

The instructions tell the agent who it is, what it does and how to work. They are a plain Markdown file called `AGENTS.md`. **Edit agent** shows this file under **Instructions**.

- **They apply to that agent only.** Each agent works in its own folder, and its `AGENTS.md` is in that folder. Your other agents and your projects do not read it.
- **They apply from the next message.** If the agent is working when you save, they apply once that work is done.
- **The limit is 32 KB.** Put longer material in another file in the agent's folder, and say in the instructions when to read it.

The folder is `~/.chitti/agents/<name>`, with the name in lowercase and dashes for spaces. You can edit `AGENTS.md` there with any editor. If the file changed while you had **Edit agent** open, Chitti does not overwrite it. It asks before it loads the saved file in place of your text.

The folder also has a small `CLAUDE.md` that points to `AGENTS.md`, because Claude looks for that name. Leave it as it is. Edit `AGENTS.md`, and Claude and Codex both follow it.

Renaming an agent does not rename its folder.

## Connected apps

The [Apps](./apps.md) page connects Gmail, Google Calendar, Notion, Linear and GitHub, and says which agents may use each one.

You may have connected more apps, such as Google Drive or Slack, to your Claude account on claude.ai. Agents in Chitti do not get them until you allow it: for one agent with **Use the apps in my Claude account** in **Edit agent**, or for all of them in **Settings → Tools**. The choice applies from the next message, and only to agents that run on Claude. They ask you before they send or change anything there.

Apps of your ChatGPT account do not work in Chitti. This does not cover tool servers and plugins you installed on this computer. **Settings → Tools** lists those servers.

## Archive and restore

Choose **Archive** from the agent's **⋯** menu to take it off your list. Its chat, folder and instructions are kept.

Archived agents are listed under **Archived** at the bottom of the agent list. Press the restore button beside one to bring it back. Its chat opens where you left it. If an agent on your list has taken its name since, rename that one first.

Chitti does not delete agents.
