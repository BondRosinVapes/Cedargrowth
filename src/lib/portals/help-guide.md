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

## Other tabs added in December 2026

- Pre-roll data. Pre-roll menu listings per store from market data that is already loaded.
- Future contacts. Stores kept for later. Only the sales manager and admins see this tab. "Move to working list" brings a store back into Accounts.
- Salespeople. Only the sales manager and admins see this tab. Give a salesperson a district (a region or counties); the open stores there become theirs and new stores there go to them. One salesperson per county. A salesperson sees their stores once Gary gives them a login.

## Purchasing, Marketing and Admin portals

- Purchasing (/purchasing): supplier inquiries by category, with filters, detail, add, edit and status. For ben@cedargrowthco.com and admins. Orders and collections stay in Nabis.
- Marketing (/marketing): find stores to work with, and keep store contacts and marketing notes. For robyn@cedargrowthco.com, torrie@cedargrowthco.com and admins. Wave, priority, assigned rep and deals stay with Sales.
- Admin (/admin): the CedarGrowth dashboard, reporting, accounts, targets, alerts, imports and the Employees list, where an admin sends login invites. For admins only.

Store and account lookups in the chat are part of Sales. Someone without Sales access gets answers from this guide only.

## The chat

The Chat button is on all four portals (Sales, Purchasing, Marketing and Admin) for anyone signed in to that portal.

- CRM Questions answers from this guide only. Everyone who can open the chat sees this tab, including reps.
- Search Requests asks the team to look something up (a store, a lead, or market data). It sends a title, an optional area or region, and the details. It does not search the database itself. Everyone signed in to a portal sees this tab.
- CRM Upgrade Requests asks for a change to a portal. It sends a title, an optional tab or area, a description, and files if wanted. Who can ask, by portal: Sales, nick@cedargrowthco.com and admins; Purchasing, ben@cedargrowthco.com, thomas@cedargrowthco.com and admins; Marketing, robyn@cedargrowthco.com, torrie@cedargrowthco.com and admins; Admin, admins only. Salespeople do not see this tab. Admins pick the portal. For a larger request, drop a Word file, an Excel file, a PDF or another file into the request box, up to 10 files of 3 MB each. Bigger files go in Google Drive, with the link pasted in the description.
- Admins see the list of requests, each labelled by portal, for example "Purchasing upgrade".

The three tabs, when all of them are shown, are in this order: Search Requests, CRM Upgrade Requests, CRM Questions.

After a request is sent, the chat says Sent. If it cannot be sent, it says Couldn't send, try again.
