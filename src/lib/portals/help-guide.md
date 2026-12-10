# CedarGrowth sales portal

This guide is the source for how the portal works. If a how-to question is not answered here, the assistant says it does not know and does not guess. Questions about a store, a count, or recent activity use read-only lookups. Those lookups only return rows the signed-in person is allowed to see. The assistant does not invent records and does not change them.

## Sign in

Sign in at /sales/signin with a confirmed CedarGrowth email and password. The sales portal itself is /sales. Someone who is not signed in does not see the portal. Someone whose address is not on a sales or admin allowlist does not see it either.

## Who can open Sales

- Admins (gary@cedargrowthco.com, kevin@cedargrowthco.com, ops@cedargrowthco.com, thomas@cedargrowthco.com) can open Sales, Purchasing, Admin, and Marketing. On Sales they see every CedarGrowth account.
- The sales manager (nick@cedargrowthco.com) opens Sales, sees every CedarGrowth account, and can set wave and priority. Nick is not an admin.
- Sales reps open Sales and see only the accounts assigned to them. They cannot set wave or priority.
- Purchasing-only people, including ben@cedargrowthco.com, do not open Sales.

## The eight tabs

The portal has eight tabs, in this order:

1. Today. Follow-ups, stale accounts, priority A stores nobody has started, and ordering accounts that need attention. It also shows today's route, or an office day when the person is not on the road.
2. Pipeline. Accounts grouped by stage.
3. Accounts. Filter and open stores. Stage, priority, notes, and follow-up can be saved. Phone, website, opening package, and buyer name appear only after the account field tables are applied.
4. Contacts. People linked to a store, or not linked yet. The list stays empty until those tables are applied. Notes on a store still save from the account.
5. Priority. Wave and priority tiers, with rosin figures when market data is already loaded. The sales manager and admins can set wave and priority. Reps cannot.
6. Route. Plan a day, a week, or a month from a start city, with a stop count and a radius. Saving a route needs the field tables. Until then, a planned route cannot be saved.
7. Samples. Sample drops for a store. Logging a drop needs the field tables. Until then, drops cannot be logged.
8. Vape data. Rosin and all-vape figures from market data that is already loaded. A missing figure stays missing. Nothing here is estimated.

## What is not live yet

The Google connection card sits above the tabs. It shows whether Google is not set up, unavailable, not connected, or connected. Mail and calendar actions need a connection. If the card says Google is not set up, that connection is not live yet.

Phone and website stay hidden while the account field tables are not applied. When they are present, the phone is a tel link and the website opens in a new tab.

## This help panel

Signed-in Sales users can open the help panel.

- CRM Questions answers from this guide only. Every signed-in Sales user sees this tab, including reps.
- Search Requests asks the team to look something up (a store, a lead, or market data). It sends a title, an optional area or region, and the details. It does not search the database itself.
- CRM Upgrade Requests asks for a change to the portal. It sends a title, an optional tab or area, and a description.

Search Requests and CRM Upgrade Requests are only for gary@cedargrowthco.com, nick@cedargrowthco.com, thomas@cedargrowthco.com, kevin@cedargrowthco.com, and ops@cedargrowthco.com. Reps do not see those two tabs.

The three tabs, when all of them are shown, are in this order: Search Requests, CRM Upgrade Requests, CRM Questions.

After a request is sent, the panel says Sent. If it cannot be sent, it says Couldn't send, try again.
