// What the Sales portal will hold, as data. Everything here is "not built yet"
// unless it carries an href to something that exists today.

export type HomeSection = { title: string; detail: string; href?: string | null };

export const SALES_SECTIONS: readonly HomeSection[] = [
  { title: 'My accounts', detail: 'Your dispensary and wholesale accounts only. The own-accounts rules are built and tested; the live list arrives in the Sales phase.' },
  { title: 'Prospects', detail: 'Prospects you are working.' },
  { title: 'Pipeline', detail: 'Your opportunities by stage. Forecast is not invoiced revenue.' },
  { title: 'Tasks and visits', detail: 'Due tasks, visits and samples.' },
  { title: 'Batches available to offer', detail: 'Released batches only.' },
  { title: 'Territory', detail: 'Your regions.' },
  { title: 'My targets', detail: 'Set individually by the sales manager. Metrics are not chosen yet.' },
];
