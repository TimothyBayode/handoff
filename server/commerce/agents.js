import { formatAmount } from '../../shared/invoices.js';

// Bots Handoff hosts itself. Their prices are set by the operator, not by the client.
export const HOSTED_AGENTS = [
  {
    id: 'follow-up-desk',
    title: 'Follow-up Desk',
    description: 'Turns your Pi invoice register into a source-linked follow-up queue.',
    category: 'Productivity',
    author: 'Handoff',
    priceSetting: 'PI_PRICE'
  }
];

export function createCatalogue(database, config) {
  let ensuring;
  function ensure() {
    ensuring ??= (async () => {
      const now = Date.now();
      for (const agent of HOSTED_AGENTS) {
        const price = agent.priceSetting ? config.price : null;
        if (price) {
          await database.query(`INSERT INTO relay_agents(id,title,description,category,author,price_stroops,active,updated_at)
            VALUES($1,$2,$3,$4,$5,$6,TRUE,$7)
            ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,
              category=EXCLUDED.category,author=EXCLUDED.author,price_stroops=EXCLUDED.price_stroops,
              active=TRUE,updated_at=EXCLUDED.updated_at`,
            [agent.id, agent.title, agent.description, agent.category, agent.author, price, now]);
        } else {
          await database.query(`INSERT INTO relay_agents(id,title,description,category,author,price_stroops,active,updated_at)
            VALUES($1,$2,$3,$4,$5,0,FALSE,$6) ON CONFLICT(id) DO NOTHING`,
            [agent.id, agent.title, agent.description, agent.category, agent.author, now]);
        }
      }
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
