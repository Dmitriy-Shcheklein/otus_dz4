# User Search API

Node.js API для поиска пользователей с использованием PostgreSQL.

## 🚀 Быстрый старт

### 1. Установка зависимостей
```bash
npm install
```

### 2. Настройка окружения
```bash
cp env.example .env
```

### 3. Запуск PostgreSQL в Docker
```bash
npm run docker:up
```

### 4. Импорт данных
```bash
npm run import:csv
```

### 5. Запуск приложения
```bash
npm run dev
```

## 📋 API Endpoints

### GET /user/search
Поиск пользователей по имени и фамилии.

**Параметры:**
- `first_name` (string, required) - Имя для поиска
- `last_name` (string, required) - Фамилия для поиска

**Пример запроса:**
```bash
curl "http://localhost:3000/user/search?first_name=Александр&last_name=Абрамов"
```

**Ответ:**
```json
[
  {
    "id": 1,
    "first_name": "Александр",
    "last_name": "Абрамов",
    "birth_date": "1915-01-01",
    "city": "Домодедово"
  }
]
```

## 🗄️ База данных

### Структура таблицы users
```sql
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    birth_date DATE NOT NULL,
    city VARCHAR(100) NOT NULL
);
```

### Индексы
```sql
CREATE INDEX idx_users_name_search ON users(first_name, last_name);
```

## 🧪 Тестирование производительности

### Запуск теста производительности
```bash
node performance-test.js
```

Тест сравнивает производительность с индексами и без них для различных уровней конкурентности (1, 10, 50, 100 запросов).

### Результаты тестирования
Отчет сохраняется в файл `performance-report.html` с графиками:
- Сравнение Latency
- Сравнение Throughput
- Анализ планов выполнения запросов
- Обоснование выбора индекса

## 📊 Производительность

### Результаты тестирования (с индексом vs без индекса):
- **1 запрос**: 90.4% улучшение (52ms → 5ms)
- **10 запросов**: 88.7% улучшение (80ms → 9ms)
- **50 запросов**: 86.9% улучшение (238ms → 31ms)
- **100 запросов**: 87.5% улучшение (430ms → 54ms)

### Анализ EXPLAIN:
- **С индексом**: Index Scan, 0.155ms, 0 строк обработано
- **Без индекса**: Parallel Seq Scan, 28.096ms, 333,310 строк обработано
- **Ускорение**: 181x

## 🛠️ Доступные команды

```bash
# Разработка
npm run dev                 # Запуск в режиме разработки
npm run start              # Запуск в продакшене

# Docker
npm run docker:up          # Запуск PostgreSQL в Docker
npm run docker:down        # Остановка Docker контейнеров
npm run docker:logs        # Просмотр логов Docker

# База данных
npm run import:csv         # Импорт данных из CSV файла

# Тестирование
node performance-test.js   # Запуск теста производительности
```


### Индексы:
- Составной B-tree индекс `(first_name, last_name)` для точного поиска
- Оптимален для условий `WHERE first_name = 'value' AND last_name = 'value'`
