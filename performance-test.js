const axios = require('axios');
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

// Создаем отдельный пул для управления индексами
const dbPool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

class PerformanceTester {
  constructor() {
    this.baseURL = 'http://localhost:3000';
    this.results = {
      withoutIndexes: {},
      withIndexes: {}
    };
    this.testData = [];
    this.loadTestData();
  }

  loadTestData() {
    try {
      const csvPath = path.join(__dirname, 'people.v2.csv');
      const csvContent = fs.readFileSync(csvPath, 'utf8');
      const lines = csvContent.split('\n').filter(line => line.trim());
      
      // Берем первые 100 записей из файла
      const firstHundredLines = lines.slice(0, 100);
      
      this.testData = firstHundredLines.map(line => {
        const [fullName, birthDate, city] = line.split(',');
        const [lastName, firstName] = fullName.split(' ');
        return { firstName: firstName?.trim(), lastName: lastName?.trim() };
      }).filter(data => data.firstName && data.lastName);
      
      console.log(`📋 Загружено ${this.testData.length} записей для тестирования (первые 100 из CSV)`);
    } catch (error) {
      console.error('❌ Ошибка загрузки CSV файла:', error.message);
      // Fallback данные
      this.testData = [
        { firstName: 'Татьяна', lastName: 'Яковлева' },
        { firstName: 'Александр', lastName: 'Абрамов' },
        { firstName: 'Иван', lastName: 'Петров' }
      ];
    }
  }

  getTestDataForConcurrency(concurrency) {
    // Для каждого уровня конкурентности используем соответствующее количество записей
    if (concurrency === 1) {
      return [this.testData[0]]; // 1 запись для 1 запроса
    } else if (concurrency === 10) {
      return this.testData.slice(0, 10); // 10 записей для 10 запросов
    } else if (concurrency === 50) {
      return this.testData.slice(0, 50); // 50 записей для 50 запросов
    } else if (concurrency === 100) {
      return this.testData.slice(0, 100); // 100 записей для 100 запросов
    }
    return this.testData.slice(0, concurrency);
  }

  async runTest() {
    console.log('🚀 Запуск тестирования производительности...\n');
    
    const concurrencyLevels = [1, 10, 50, 100];
    
    for (const concurrency of concurrencyLevels) {
      console.log(`\n📊 Тестирование с ${concurrency} одновременными запросами:`);
      
      // Тест БЕЗ индексов
      console.log('  🔴 БЕЗ индексов:');
      await this.dropIndexes();
      await this.runLoadTest(concurrency, 'withoutIndexes');
      
      // Небольшая пауза между тестами
      await this.sleep(2000);
      
      // Тест С индексами
      console.log('  🟢 С индексами:');
      await this.createIndexes();
      await this.runLoadTest(concurrency, 'withIndexes');
      
      // Пауза между уровнями нагрузки
      await this.sleep(3000);
    }
    
    await this.generateReport();
    await dbPool.end();
  }

  async dropIndexes() {
    const client = await dbPool.connect();
    try {
      await client.query('DROP INDEX IF EXISTS idx_users_name_search');
      console.log('    ✅ Индексы удалены');
    } catch (error) {
      console.log('    ⚠️ Ошибка при удалении индексов:', error.message);
    } finally {
      client.release();
    }
  }

  async createIndexes() {
    const client = await dbPool.connect();
    try {
      // Создаем составной индекс для поиска по связке first_name + last_name
      await client.query('CREATE INDEX IF NOT EXISTS idx_users_name_search ON users(first_name, last_name)');
      
      console.log('    ✅ Индексы созданы');
    } catch (error) {
      console.log('    ⚠️ Ошибка при создании индексов:', error.message);
    } finally {
      client.release();
    }
  }

  async runLoadTest(concurrency, testType) {
    const startTime = Date.now();
    const promises = [];
    
    // Получаем конкретные данные для данного уровня конкурентности
    const testDataForConcurrency = this.getTestDataForConcurrency(concurrency);
    
    console.log(`    🔍 Используем ${testDataForConcurrency.length} конкретных записей из CSV`);
    
    // Показываем первые несколько имен для примера
    const sampleNames = testDataForConcurrency.slice(0, 3).map(data => `${data.firstName} ${data.lastName}`).join(', ');
    console.log(`    📝 Примеры: ${sampleNames}${testDataForConcurrency.length > 3 ? '...' : ''}`);
    
    // Используем конкретные данные из CSV для каждого запроса
    for (let i = 0; i < concurrency; i++) {
      const testData = testDataForConcurrency[i];
      promises.push(this.makeRequest(testData.firstName, testData.lastName));
    }
    
    const results = await Promise.allSettled(promises);
    const endTime = Date.now();
    const duration = endTime - startTime;
    
    const successful = results.filter(r => r.status === 'fulfilled' && r.value.success).length;
    const failed = results.filter(r => r.status === 'rejected' || !r.value.success).length;
    const successRate = (successful / results.length) * 100;
    
    const latencies = results
      .filter(r => r.status === 'fulfilled' && r.value.success)
      .map(r => r.value.latency);
    
    const avgLatency = latencies.length > 0 ? 
      latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
    
    const minLatency = latencies.length > 0 ? Math.min(...latencies) : 0;
    const maxLatency = latencies.length > 0 ? Math.max(...latencies) : 0;
    
    const throughput = (successful / duration) * 1000; // req/s
    
    console.log(`    📈 Результаты:`);
    console.log(`      - Успешных: ${successful}/${results.length} (${successRate.toFixed(1)}%)`);
    console.log(`      - Неудачных: ${failed}`);
    console.log(`      - Throughput: ${throughput.toFixed(2)} req/s`);
    console.log(`      - Avg Latency: ${avgLatency.toFixed(0)}ms`);
    console.log(`      - Min Latency: ${minLatency}ms`);
    console.log(`      - Max Latency: ${maxLatency}ms`);
    console.log(`      - Duration: ${duration}ms`);
    console.log(`      - Тестовые данные: ${testDataForConcurrency.length} конкретных записей из первых 100 CSV`);
    
    // Показываем разницу в производительности
    if (testType === 'withIndexes' && this.results.withoutIndexes[concurrency]) {
      const withoutIndexes = this.results.withoutIndexes[concurrency];
      const improvement = ((withoutIndexes.avgLatency - avgLatency) / withoutIndexes.avgLatency) * 100;
      console.log(`    🎯 Улучшение: ${improvement.toFixed(1)}% (${withoutIndexes.avgLatency}ms → ${avgLatency.toFixed(0)}ms)`);
    }
    
    // Сохраняем результаты
    this.results[testType][concurrency] = {
      successful,
      failed,
      successRate,
      throughput,
      avgLatency,
      minLatency,
      maxLatency,
      duration
    };
  }

  async makeRequest(firstName, lastName) {
    const startTime = Date.now();
    
    try {
      const response = await axios.get(`${this.baseURL}/user/search`, {
        params: {
          first_name: firstName,
          last_name: lastName
        },
        timeout: 60000, // Увеличиваем timeout до 60 секунд
        // Отключаем кэширование
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache'
        }
      });
      
      const latency = Date.now() - startTime;
      return {
        success: true,
        latency,
        status: response.status,
        dataLength: response.data.length
      };
    } catch (error) {
      const latency = Date.now() - startTime;
      return {
        success: false,
        latency,
        error: error.message,
        status: error.response?.status || 0
      };
    }
  }

  async generateReport() {
    console.log('\n📊 Генерация отчета...');
    
    const concurrencyLevels = Object.keys(this.results.withoutIndexes).map(Number).sort((a, b) => a - b);
    
    const html = `<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Тест производительности User Search API</title>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <style>
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            margin: 0;
            padding: 20px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: #333;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: white;
            border-radius: 15px;
            box-shadow: 0 20px 40px rgba(0,0,0,0.1);
            overflow: hidden;
        }
        .header {
            background: linear-gradient(135deg, #2c3e50 0%, #34495e 100%);
            color: white;
            padding: 30px;
            text-align: center;
        }
        .header h1 {
            margin: 0;
            font-size: 2.5em;
            font-weight: 300;
        }
        .content {
            padding: 40px;
        }
        .section {
            margin-bottom: 40px;
            padding: 30px;
            background: #f8f9fa;
            border-radius: 10px;
            border-left: 5px solid #3498db;
        }
        .chart-container {
            position: relative;
            height: 400px;
            margin: 20px 0;
        }
        .metrics-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
            gap: 20px;
            margin: 20px 0;
        }
        .metric-card {
            background: white;
            padding: 20px;
            border-radius: 10px;
            box-shadow: 0 5px 15px rgba(0,0,0,0.1);
            border-left: 4px solid #e74c3c;
        }
        .improvement {
            background: #d4edda;
            border: 1px solid #c3e6cb;
            padding: 15px;
            border-radius: 8px;
            margin: 15px 0;
        }
        .improvement h3 {
            color: #155724;
            margin-top: 0;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🚀 Тест производительности User Search API</h1>
            <p>Сравнение производительности с индексами и без них</p>
        </div>
        
        <div class="content">
            <div class="section">
                <h2>📊 Сравнение Latency</h2>
                <div class="chart-container">
                    <canvas id="latencyChart"></canvas>
                </div>
            </div>
            
            <div class="section">
                <h2>📊 Сравнение Throughput</h2>
                <div class="chart-container">
                    <canvas id="throughputChart"></canvas>
                </div>
            </div>
            
            <div class="section">
                <h2>📊 Сравнение Success Rate</h2>
                <div class="chart-container">
                    <canvas id="successRateChart"></canvas>
                </div>
            </div>
            
            <div class="improvement">
                <h3>🎯 Ключевые оптимизации:</h3>
                <ul>
                    <li><strong>Пул соединений:</strong> 100 соединений</li>
                    <li><strong>PostgreSQL max_connections:</strong> 200</li>
                    <li><strong>Connection timeout:</strong> 10 секунд</li>
                    <li><strong>Оптимизированные настройки PostgreSQL</strong></li>
                </ul>
            </div>
        </div>
    </div>

    <script>
        const concurrencyLevels = ${JSON.stringify(concurrencyLevels)};
        const withoutIndexes = ${JSON.stringify(this.results.withoutIndexes)};
        const withIndexes = ${JSON.stringify(this.results.withIndexes)};
        
        // График Latency
        const latencyCtx = document.getElementById('latencyChart').getContext('2d');
        new Chart(latencyCtx, {
            type: 'line',
            data: {
                labels: concurrencyLevels.map(c => c + ' запросов'),
                datasets: [{
                    label: 'БЕЗ индексов',
                    data: concurrencyLevels.map(c => withoutIndexes[c]?.avgLatency || 0),
                    borderColor: '#e74c3c',
                    backgroundColor: 'rgba(231, 76, 60, 0.1)',
                    tension: 0.4,
                    pointRadius: 6
                }, {
                    label: 'С индексами',
                    data: concurrencyLevels.map(c => withIndexes[c]?.avgLatency || 0),
                    borderColor: '#27ae60',
                    backgroundColor: 'rgba(39, 174, 96, 0.1)',
                    tension: 0.4,
                    pointRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: { display: true, text: 'Сравнение Latency (мс)', font: { size: 16, weight: 'bold' } }
                },
                scales: {
                    y: { beginAtZero: true, title: { display: true, text: 'Latency (мс)' } },
                    x: { title: { display: true, text: 'Количество одновременных запросов' } }
                }
            }
        });
        
        // График Throughput
        const throughputCtx = document.getElementById('throughputChart').getContext('2d');
        new Chart(throughputCtx, {
            type: 'bar',
            data: {
                labels: concurrencyLevels.map(c => c + ' запросов'),
                datasets: [{
                    label: 'БЕЗ индексов',
                    data: concurrencyLevels.map(c => withoutIndexes[c]?.throughput || 0),
                    backgroundColor: 'rgba(231, 76, 60, 0.8)'
                }, {
                    label: 'С индексами',
                    data: concurrencyLevels.map(c => withIndexes[c]?.throughput || 0),
                    backgroundColor: 'rgba(39, 174, 96, 0.8)'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: { display: true, text: 'Сравнение Throughput (req/s)', font: { size: 16, weight: 'bold' } }
                },
                scales: {
                    y: { beginAtZero: true, title: { display: true, text: 'Throughput (req/s)' } },
                    x: { title: { display: true, text: 'Количество одновременных запросов' } }
                }
            }
        });
        
        // График Success Rate
        const successRateCtx = document.getElementById('successRateChart').getContext('2d');
        new Chart(successRateCtx, {
            type: 'line',
            data: {
                labels: concurrencyLevels.map(c => c + ' запросов'),
                datasets: [{
                    label: 'БЕЗ индексов',
                    data: concurrencyLevels.map(c => withoutIndexes[c]?.successRate || 0),
                    borderColor: '#e74c3c',
                    backgroundColor: 'rgba(231, 76, 60, 0.1)',
                    tension: 0.4,
                    pointRadius: 6
                }, {
                    label: 'С индексами',
                    data: concurrencyLevels.map(c => withIndexes[c]?.successRate || 0),
                    borderColor: '#27ae60',
                    backgroundColor: 'rgba(39, 174, 96, 0.1)',
                    tension: 0.4,
                    pointRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: { display: true, text: 'Сравнение Success Rate (%)', font: { size: 16, weight: 'bold' } }
                },
                scales: {
                    y: { beginAtZero: true, max: 100, title: { display: true, text: 'Success Rate (%)' } },
                    x: { title: { display: true, text: 'Количество одновременных запросов' } }
                }
            }
        });
    </script>
</body>
</html>`;
    
    require('fs').writeFileSync('performance-report.html', html);
    console.log('✅ Отчет сохранен: performance-report.html');
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Запуск теста
const tester = new PerformanceTester();
tester.runTest().catch(console.error);
