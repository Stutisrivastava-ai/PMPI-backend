const { insertStatusColumnOrderInProjectTable } = require('./service/script.service');
const executeScript = async () => {
	try {
		await insertStatusColumnOrderInProjectTable();
	}
	catch (exception) {
    console.log('index.js-start() - executeScript: Failed', exception); // eslint-disable-line
		process.exit(1);
	}
};

executeScript();