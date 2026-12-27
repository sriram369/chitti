# Security policy

## Report a vulnerability

Please report it privately, not in a public issue:

**[Report a vulnerability on GitHub](https://github.com/sriram369/chitti/security/advisories/new)**

Tell us:

- what someone could do with it, and what they would need first
- the steps, or a small test, that show it
- your Chitti version (**Settings → About**) and operating system

You should hear back within seven days. If the report is confirmed we fix it, publish a release and an advisory, and credit you unless you would rather we did not. Please give us 90 days before you publish details.

Testing in good faith against your own copy of Chitti is welcome. Do not test against other people's machines or accounts.

## Supported versions

Only the [latest release](https://github.com/sriram369/chitti/releases/latest) gets security fixes.

## What Chitti protects

Chitti runs coding agents on your computer **with your own permissions**. It is not a sandbox: an agent with full access can do anything you can. What Chitti does promise is that:

- nobody can use your Chitti without pairing with it first, and it listens only on your own computer unless you turn on sharing
- an agent set to ask for approval does not act before you answer
- web pages, files and agent replies shown inside Chitti cannot run code in the app itself
- your keys and tokens do not reach logs, other people or agents that were not given them

A way around any of these is a vulnerability. The [security model](./docs/internals/19_security-model.md) has the full list, including what is intended.

A problem that also exists in [T3 Code](https://github.com/pingdotgg/t3code), which Chitti is built on, is worth reporting there as well. We pass on the ones we recognize.
