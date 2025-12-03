require('dotenv').config();
// Initialize database connection using the shared connection utility
const { createDbConnection, closeDbConnection } = require('../../db-connection.js');
const client = createDbConnection();



/**
 * This function is used to insert data in the status_order column in project table
 */
const insertStatusColumnOrderInProjectTable = async () => {

	try {
		// Making DB connection
		await client.connect();
		console.log('Script start to set status column order in project table'); // eslint-disable-line

		// Query to get org_id based on the email
		const query = `SELECT project_id, ARRAY_AGG(id) AS statuses FROM public.ticket_attributes WHERE category = 'status'  AND project_id IS NOT NULL GROUP BY project_id;`; // eslint-disable-line
		const res = await client.query(query);

		// query to get default status column id
		const defaultStatusQuery = `
									SELECT id, name
									FROM ticket_attributes 
									WHERE category = 'status' 
									AND project_id IS NULL
									ORDER BY 
									CASE name
										WHEN 'To Do' THEN 1
										WHEN 'In Progress' THEN 2
										WHEN 'Blocked' THEN 3
										WHEN 'Review' THEN 4
										WHEN 'Closed' THEN 5
										ELSE 6
									END;
									;`;
		const defaultStatus = await client.query(defaultStatusQuery);
		const defaultStatusIds = defaultStatus.rows.map(({ id }) => id);

		// update each project with ordered status ids
		for (const row of res.rows) {
			let orderedStatusesIds = [...defaultStatusIds, ...row.statuses];
			const updateQuery = `UPDATE projects SET status_order = $1 WHERE id = $2;`; // eslint-disable-line
			await client.query(updateQuery, [orderedStatusesIds, row.project_id]);
		}

		// query to fetch update status order for projects which is not updated in the above loop
		const updateQuery = `UPDATE projects SET status_order = $1 WHERE status_order='{}';`; // eslint-disable-line
		await client.query(updateQuery, [defaultStatusIds]);
		// Closing the DB connection
		await closeDbConnection();
		console.log('Script end to set status column order in project table'); // eslint-disable-line
	} catch (error) {
		console.error('assignOrgId: Error in assigning org_id:', error); // eslint-disable-line
		await closeDbConnection();
	}
};

module.exports = {
	insertStatusColumnOrderInProjectTable
};
