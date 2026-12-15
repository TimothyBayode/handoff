import { formatAmount } from '../../shared/invoices.js';

// Bots Handoff hosts itself. Their prices are set by the operator, not by the client.
export const DEFAULT_AGENT = {
  id: 'follow-up-desk',
  title: 'Follow-up Desk',
  description: 'Turns your Pi invoice register into a source-linked follow-up queue.',
  category: 'Productivity',
  author: 'Handoff'
};

export function createCatalogue(database, config) {
  let ensuring;
  // HANDOFF_HOSTED_AGENTS adds or replaces bots; HANDOFF_PI_PRICE prices Follow-up Desk.
  function seeds() {
    const agents = new Map();
    if (config.price) agents.set(DEFAULT_AGENT.id, {...DEFAULT_AGENT, price: config.price});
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
      const rows = (await database.query('SELECT * FROM relay_agents WHERE id=$1 AND active=TRUE',[id])).rows;
      return rows[0] ? present(rows[0]) : null;
    }
  };
}
