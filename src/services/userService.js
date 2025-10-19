const { getPool } = require('../config/database');

const searchUsers = async (firstName, lastName) => {
  const pool = getPool();
  const client = await pool.connect();
  
  try {
    const query = `
      SELECT 
        id,
        first_name,
        last_name,
        birth_date,
        city
      FROM users 
      WHERE 
        first_name LIKE $1 
        AND last_name LIKE $2
      ORDER BY id
    `;
    
    const values = [firstName, lastName];
    const result = await client.query(query, values);
    
    return result.rows;
  } finally {
    client.release();
  }
};

module.exports = {
  searchUsers
};
