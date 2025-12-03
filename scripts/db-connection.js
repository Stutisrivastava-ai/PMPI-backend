const { Client } = require('pg');
require('dotenv').config();

let client;

function createDbConnection() {
	client = new Client({
		host: process.env.DB_HOST,
		port: process.env.DB_PORT,
		database: process.env.DB_NAME,
		user: process.env.DB_USERNAME,
		password: process.env.DB_PASSWORD,
	});
	return client;
}

async function closeDbConnection() {
	if (client) {
		await client.end();
    console.log('Database connection closed.'); // eslint-disable-line
	}
}

module.exports = { createDbConnection, closeDbConnection };