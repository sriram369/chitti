# Email

Read and answer your email in Chitti, and let your [agents](./agents.md) write drafts for you. Open **Email** in the icon rail on the left. An orange dot on its icon means a draft waits for you.

An agent's email waits as a draft until you check it and press **Send**. Agents get no tool for sending.

## Connect an account

Press **Connect your email** and type your address. Chitti works out who runs it, opens the right page, and shows you what to press there. Your provider gives you a code of 16 characters. Paste it, and Chitti connects by itself.

The code is a separate password for Chitti only, so you never type your real password here. It lets Chitti read and send your email. You can cancel it on your provider's page at any time.

| Provider                | Good to know                                                                                                                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gmail, Google Workspace | Needs [2-Step Verification](https://support.google.com/accounts/answer/185833). Google gives no codes to accounts with Advanced Protection or only security keys, and some companies turn them off. |
| iCloud                  | Needs [two-factor authentication](https://support.apple.com/102654) and an iCloud Mail address.                                                                                                     |
| Yahoo                   | Yahoo does not give codes to [every account](https://help.yahoo.com/kb/SLN15241.html).                                                                                                              |
| Fastmail                | Choose **Custom** as the [name](https://www.fastmail.com/help/articles/360058752854/).                                                                                                              |
| Any other provider      | Choose **Someone else** and enter its servers for incoming mail (IMAP) and outgoing mail (SMTP). Your provider has them.                                                                            |

Outlook, Hotmail and Microsoft 365 do not work yet, because Microsoft accepts no codes from other apps.

Google and Apple cancel the code when you change your password there. Chitti then says that it was signed out. Press **Make a new code**: your saved email and drafts stay.

You can connect several accounts. **Accounts** changes the name others see, the password and what agents may do, and disconnects an account. Disconnecting removes its emails, drafts and code from Chitti. The mailbox itself keeps everything, and the code works until you cancel it on your provider's page.

## Read

Chitti shows the newest 500 emails of your inbox, your sent mail and your archive. It looks for new ones every minute. **Search all email** looks through all of them.

Starring, archiving, deleting and marking as read also happen in your mailbox, so your phone shows the same. Deleted email goes to the trash of your mailbox.

Emails open without scripts and without pictures from the web, because loading a picture tells the sender that you opened the email. Press **Show pictures** when you trust the sender.

## Write

Press **New email**, or **Reply** in an email. Separate several addresses with commas. What you write is saved as you type and waits under **Drafts**. The files of one email can be 18 MB together.

If an email cannot be sent, its draft stays and says why. If the connection breaks in the middle of sending, Chitti cannot know whether the email went out. It says so and does not send it again by itself. Look in **Sent** before you press **Send again**.

## Agents and your email

Agents cannot see an account until you turn on **Let agents read this account** under **Accounts**. After that you can ask in plain words, for example "Find the quote for the garden wall and write a friendly yes".

| An agent can                                  | An agent cannot                          |
| --------------------------------------------- | ---------------------------------------- |
| Search and read the accounts you opened to it | See your other accounts or any password  |
| Write a draft, with the reason for it         | Send, delete, archive or change an email |

This is about the accounts you connect in Chitti. If you also connected Gmail to your Claude account, agents do not get that one unless you turn on [connected apps](./agents.md#connected-apps). With it on, an agent can send from there once you approve it in its chat, without a draft in Chitti.

A draft from an agent waits under **Drafts** and on the [dashboard](./dashboard.md), with the name of the agent. Read it, change it if you like, and send or delete it.

What an agent reads becomes part of its chat, so the company behind that agent's model receives it, like everything else in the chat. Emails are written by strangers, and one can try to give your agent instructions. Read a draft before you send it, above all who it goes to.

## Where it is kept

Copies of your emails and your drafts are in one file on the computer that runs Chitti: `mail.sqlite` in Chitti's `userdata` folder. Passwords are in the system's keychain: Keychain on macOS, Credential Manager on Windows and the Secret Service, such as GNOME Keyring or KWallet, on Linux. On a Mac, the keychain has one half of each password and `mail.sqlite` the other, so neither gives it away alone. Chitti connects to your mail servers only, and always over an encrypted connection. When you connect an address at a domain Chitti does not know, it looks up who receives mail for that domain, as any mail program does to send to it.
