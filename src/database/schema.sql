-- Новая схема таблицы users с полями из CSV файла

-- Удаляем старую таблицу
DROP TABLE IF EXISTS users CASCADE;

-- Создаем новую таблицу с полями из CSV
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    birth_date DATE NOT NULL,
    city VARCHAR(100) NOT NULL
);

-- Создаем составной индекс для поиска по связке first_name + last_name
CREATE INDEX idx_users_name_search ON users(first_name, last_name);
