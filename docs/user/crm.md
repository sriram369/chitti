# CRM

The CRM keeps your customers and their payments. Your [agents](./agents.md) can look things up in it and suggest changes, but only you change it. Open **CRM** in the icon rail on the left. An orange dot on its icon means a suggestion waits for you.

## Customers

Press **New customer**. Only the name is needed. The rest can wait: company, email, phone, stage, the next step and its day, and notes.

| Stage        | Meaning                  |
| ------------ | ------------------------ |
| **Lead**     | May become a customer.   |
| **In talks** | You are talking.         |
| **Active**   | Buys from you.           |
| **Past**     | No longer buys from you. |

Click a customer to see everything about them. **⋯** has **Delete customer**, which also deletes their notes, payments and suggestions for good.

## Payments

Press **New payment** to write down what a customer owes or has paid. A payment that is due before today is marked as late. Choose **Mark as paid today** from its **⋯** menu when the money arrives.

Payments are notes for you. Chitti moves no money and connects to no bank. Different currencies are added up separately.

## Suggestions from agents

Ask an agent in plain words, for example "Jonas accepted the offer, add the second half of the website payment". The agent looks the customer up and leaves a suggestion with its reason. It waits under **Suggestions**, on the customer's own page and on the [dashboard](./dashboard.md).

Press **Accept** to apply it or **Decline** to drop it. Nothing in the CRM changes before you accept. Notes from an agent are added below yours and replace nothing.

What an agent reads from the CRM becomes part of its chat, so the company behind that agent's model receives it, like everything else in the chat.

## Export

**Export** saves the list you see, with its search and filter, as a CSV file for Excel, Numbers or Google Sheets.

## Where it is kept

The CRM is one file on the computer that runs Chitti: `chitti.sqlite` in Chitti's `userdata` folder. It is not uploaded anywhere. Copy that file while Chitti is closed to back it up.
