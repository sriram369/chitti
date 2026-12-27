# Meeting rooms

A meeting room is one chat with several of your [agents](./agents.md). Everyone in it reads the same messages, and the agents can answer you and each other.

## Make a room

Press **+** above the agent list and choose **New meeting room**.

| Field           | What it is                                                                               |
| --------------- | ---------------------------------------------------------------------------------------- |
| **Name**        | What the meeting is about, up to 60 characters.                                          |
| **Agents**      | Two to eight of your agents.                                                             |
| **Pause after** | How many replies the agents may write before they wait for you. You can choose up to 30. |

To change any of these later, click the room's name at the top of its chat, or open **⋯** in the list and choose **Edit meeting room**.

## Who answers

- **Write a message** and every agent gets a turn, in the order you picked them. An agent may stay silent when the message is not meant for it.
- **Name agents with `@`** and only they answer. `@all` names everyone.
- **Agents can call on each other** the same way. The one they name answers next.

Agents speak one at a time, so each one knows what the others just said. You can write while they talk. Your newest message then decides who speaks next.

## Pause and stop

Agents that ask each other questions could go on without end, and every reply uses your subscription. After the number of replies in **Pause after** they wait. Press **Let them go on** to allow the same number again, or write a message.

The stop button in the message box stops the agent that is working and everyone waiting after it.

## What agents may do in a room

Each agent works in its own folder, follows its own `AGENTS.md`, and uses the model and [permissions](./permission-modes.md) set in its own chat. Change them there and they apply to its next turn in the room.

When an agent needs your approval or an answer, the room says so. Press **Answer** to open the request, or approve it from the [dashboard](./dashboard.md). **Show work** beside a reply opens everything the agent did to write it.

What is said in a room stays in the room. An agent's own chat does not know about it.

## Archive and restore

Choose **Archive** from the room's **⋯** menu. The agents stop and the messages are kept. Restore a room from **Archived** at the bottom of the list.

An archived agent does not speak in its rooms until you restore it.

## Limits

- Messages are text. To give the agents a file, write its full path in your message.
- An agent that has missed a lot is given the newest 40 messages.
- If Chitti closes while agents are talking, the turn that was running is not posted. Press **Ask again** or write a message.
