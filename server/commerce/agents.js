import { formatAmount, parseAmount } from '../../shared/invoices.js';

// Bots Handoff hosts itself. Prices are fixed server-side defaults; operator
// configuration can override these listings but cannot add unsupported agents.
export const BUILT_IN_AGENTS = [
  {
    id: 'follow-up-desk',
    title: 'Follow-up Desk',
    description: 'Turns your Pi invoice register into a source-linked follow-up queue.',
    category: 'Productivity',
    author: 'Handoff',
    price: '1.25'
  },
  {
    id: 'recap-desk',
    title: 'Recap Desk',
    description: 'Reviews meeting notes and drafts a recap with clear decisions and next steps.',
    category: 'Writing & Content',
    author: 'Handoff',
    price: '0.75'
  },
  {
    id: 'support-reply-desk',
    title: 'Support Reply Desk',
    description: 'Sorts customer messages by urgency and drafts source-linked replies for your review.',
    category: 'Customer Service',
    author: 'Handoff',
    price: '1'
  },
  {
    id: 'prospect-brief-desk',
    title: 'Prospect Brief Desk',
    description: 'Turns prospect notes into a concise brief with open questions and an outreach angle.',
    category: 'Sales',
    author: 'Handoff',
    price: '1.5'
  }
].map(agent => ({ ...agent, price: parseAmount(agent.price) }));

export function createCatalogue(database, config) {
  let ensuring;
  // HANDOFF_HOSTED_AGENTS overrides a built-in listing.
  // HANDOFF_PI_PRICE overrides the Follow-up Desk price.
  function seeds() {
    const agents = new Map(BUILT_IN_AGENTS.map(agent => [agent.id, agent]));
    if (config.price) agents.set('follow-up-desk', { ...agents.get('follow-up-desk'), price: config.price });
    for (const agent of config.hostedAgents ?? []) agents.set(agent.id, agent);
    return [...agents.values()];
  }
  function ensure() {
    ensuring ??= (async () => {
      const now = Date.now();
      const agents = seeds();
      for (const agent of agents) {
        await database.query(`INSERT INTO relay_agents(id,title,description,category,author,price_stroops,active,updated_at)
          VALUES($1,$2,$3,$4,$5,$6,TRUE,$7)
          ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,
            category=EXCLUDED.category,author=EXCLUDED.author,price_stroops=EXCLUDED.price_stroops,
            active=TRUE,updated_at=EXCLUDED.updated_at`,
          [agent.id, agent.title, agent.description, agent.category, agent.author, agent.price, now]);
      }
      const keep = agents.map((agent, index) => `$${index + 2}`);
      const retire = keep.length
        ? `UPDATE relay_agents SET active=FALSE,updated_at=$1 WHERE id NOT IN (${keep.join(",")})`
        : 'UPDATE relay_agents SET active=FALSE,updated_at=$1';
      await database.query(retire, [now, ...agents.map(agent => agent.id)]);
    })().catch(error => { ensuring = undefined; throw error; });
    return ensuring;
  }
  const present = row => ({ id: row.id, title: row.title, description: row.description,
    category: row.category, author: row.author, price: formatAmount(row.price_stroops) });
  return {
    ensure,
    async list() {
      await ensure();
      const rows = (await database.query('SELECT * FROM relay_agents WHERE active=TRUE ORDER BY title,id')).rows;
      return rows.map(present);
    },
    async get(id) {
      await ensure();
      const rows = (await database.query('SELECT * FROM relay_agents WHERE id=$1 AND active=TRUE', [id])).rows;
      return rows[0] ? present(rows[0]) : null;
    }
  };
}
