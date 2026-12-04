// Static planning checklists for the Marketing portal, slice M1. Read only,
// kept in code until saved checklists arrive with the schedule slice. Plain
// logistics only: no promotions, no giveaways, no product pricing.

export type Checklist = { id: string; title: string; when: string; items: string[] };

export const CHECKLISTS: readonly Checklist[] = [
  {
    id: 'showcase',
    title: 'Dispensary showcase',
    when: 'Before the day',
    items: [
      'Confirm the date, time and setup space with the store contact',
      'Confirm who from the store is hosting and their phone number',
      'Check the assigned rep and tell them the date',
      'Confirm who from CedarGrowth is attending and who leads',
      'Pack the approved display materials',
      'Add a follow-up task for the day after',
    ],
  },
  {
    id: 'budtender',
    title: 'Budtender session',
    when: 'Before the day',
    items: [
      'Confirm the session time with the store manager',
      'Confirm the space and how many staff can attend',
      'Check the assigned rep and tell them the date',
      'Prepare the session outline for CedarGrowth products',
      'Add a follow-up note with who attended',
    ],
  },
  {
    id: 'trade-show',
    title: 'Trade show',
    when: 'Weeks ahead',
    items: [
      'Confirm the booth, the dates and the organizer contact',
      'List the target stores attending and their assigned reps',
      'Agree who staffs the booth and the shift times',
      'Confirm shipping and setup times',
      'Add follow-up tasks for every store met',
    ],
  },
  {
    id: 'street-team',
    title: 'Street team shift',
    when: 'Before the shift',
    items: [
      'Confirm the team members and the shift lead',
      'Confirm the area and the stores nearby on the target list',
      'Share the shift time and the meeting point',
      'Collect notes from the team after the shift',
    ],
  },
];
