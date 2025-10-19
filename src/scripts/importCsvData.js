const fs = require('fs');
const { Pool } = require('pg');
const { connectDB } = require('../config/database');
require('dotenv').config();

async function importCsvData() {
  console.log('📊 Начинаем импорт данных из CSV...');
  
  try {
    await connectDB();
    
    const pool = new Pool({
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
      password: process.env.DB_PASSWORD,
      port: process.env.DB_PORT,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });

    const client = await pool.connect();
    
    try {
      // Читаем CSV файл
      const csvData = fs.readFileSync('people.v2.csv', 'utf8');
      const lines = csvData.split('\n').filter(line => line.trim());
      
      console.log(`📋 Найдено ${lines.length} записей в CSV файле`);
      
      // Пропускаем заголовок
      const dataLines = lines.slice(1);
      
      let importedCount = 0;
      const batchSize = 1000;
      
      for (let i = 0; i < dataLines.length; i += batchSize) {
        const batch = dataLines.slice(i, i + batchSize);
        const values = [];
        const placeholders = [];
        
        batch.forEach((line, index) => {
          const [fullName, birthDate, city] = line.split(',');
          const [lastName, firstName] = fullName.split(' ').map(name => name.trim());
          
          if (firstName && lastName && birthDate && city) {
            const baseIndex = i + index;
            values.push(firstName, lastName, birthDate, city);
            placeholders.push(`($${baseIndex * 4 + 1}, $${baseIndex * 4 + 2}, $${baseIndex * 4 + 3}, $${baseIndex * 4 + 4})`);
          }
        });
        
        if (values.length > 0) {
          const query = `
            INSERT INTO users (first_name, last_name, birth_date, city)
            VALUES ${placeholders.join(', ')}
          `;
          
          await client.query(query, values);
          importedCount += batch.length;
          
          if (importedCount % 10000 === 0) {
            console.log(`✅ Импортировано ${importedCount} записей...`);
          }
        }
      }
      
      console.log(`🎉 Импорт завершен! Импортировано ${importedCount} записей`);
      
      // Создаем индексы после импорта данных
      console.log('🔧 Создаем индексы...');
      await client.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      await client.query('CREATE INDEX IF NOT EXISTS idx_users_first_name_pattern ON users USING gin(first_name gin_trgm_ops)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_users_last_name_pattern ON users USING gin(last_name gin_trgm_ops)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_users_name_btree ON users(first_name, last_name)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_users_city ON users(city)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_users_birth_date ON users(birth_date)');
      
      console.log('✅ Индексы созданы успешно!');
      
    } finally {
      client.release();
      await pool.end();
    }
    
  } catch (error) {
    console.error('❌ Ошибка при импорте данных:', error);
    process.exit(1);
  }
}

// Запуск импорта
importCsvData();
