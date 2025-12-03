/* eslint-disable */
const fs = require('fs');
const path = require('path');
// Load environment variables from local .env file in migration directory
require('dotenv').config({ path: path.join(__dirname, '.env') });

/**
 * Executes a specific migration script based on the script path
 * Currently supports Excel-based task migration
 * 
 * @param {string} scriptPath - Path to the migration script to execute
 * @throws {Error} If script execution fails or script type is unknown
 */
async function runScript(scriptPath) {
	try {
		console.log(`Running script: ${scriptPath}`);
    
		// Handle Excel migration script execution
		if (scriptPath.includes('excel-migration-script')) {
			const { importTasks } = require('./excel-migration-script');
      
			// Construct file paths using environment variables with fallback defaults
			const mappingFilePath = path.join(__dirname, 'files', process.env.EXCEL_MASTER_FILE || 'excel_master.xlsx');
			const tasksFilePath = path.join(__dirname, 'files', process.env.TASK_DATA_FILE || 'data.xlsx');
      
			console.log(`Using mapping file: ${mappingFilePath}`);
			console.log(`Using tasks file: ${tasksFilePath}`);
			console.log('Starting Excel migration...');
      
			// Execute the main import function with file paths
			await importTasks({ mappingFilePath, tasksFilePath });
			console.log('Excel migration completed.');
		} else {
			console.error(`Unknown script: ${scriptPath}`);
		}
    
		console.log(`Script completed: ${scriptPath}`);
	} catch (error) {
		console.error(`Error running script ${scriptPath}:`, error);
		throw error;
	}
}

/**
 * Main entry point for the migration script runner
 * Validates command line arguments and executes the specified migration script
 * 
 * Usage: node index.js <script-name>
 * Example: node index.js excel-migration-script
 */
async function main() {
	// Extract script name from command line arguments
	const scriptName = process.argv[2];
  
	// Validate that a script name was provided
	if (!scriptName) {
		console.error('Usage: node scripts/sprint-2.0.0/data-migration/index.js <script-name>');
		console.error('Available scripts:');
    
		// List all available migration scripts in the directory
		const files = fs.readdirSync(__dirname);
		files.forEach(file => {
			if (file.endsWith('.js') && file !== 'index.js') {
				console.error(`  ${file.replace('.js', '')}`);
			}
		});
    
		process.exit(1);
	}
  
	const scriptPath = path.join(__dirname, `${scriptName}.js`);
  
	// Verify the script file exists before attempting to run it
	if (!fs.existsSync(scriptPath)) {
		console.error(`Script not found: ${scriptName}`);
		process.exit(1);
	}
  
	// Execute the migration script
	await runScript(scriptPath);
}

// Execute main function only when this file is run directly (not imported)
if (require.main === module) {
	main().catch(error => {
		console.error('Script execution failed:', error);
		process.exit(1);
	});
}

module.exports = { runScript };