const bunyan = require('bunyan');
const path = require('path');
const appDir = path.dirname(require.main.filename);
const LM_LOGGING_MODULE = process.env.LM_LOGGING_MODULE || 0;
let childLoggers = {};
const getStreamingConfig = () => {
	let stream = [
		{
			level: 'info',
			stream: process.stdout
		}
	];
	if (LM_LOGGING_MODULE == '1') {
		stream = [
			{
				type: 'rotating-file',
				level: 'info',
				path: appDir + '/pmpi-api.log',
				period: '1h', // hourly rotation
				count: 0 // keep 0 back copies
			}
		];
	}
	return stream;
};
const logger = bunyan.createLogger({
	name: 'pmpi-api',
	streams: getStreamingConfig()
});
const _getChildLogger = (componentName) => {
	if (childLoggers[componentName]) {
		return childLoggers[componentName];
	}
	childLoggers[componentName] = logger.child({
		component: componentName
	});
	return childLoggers[componentName];
};
// create child logger class and methods
class Logger{
	constructor( componentName ){
		this.componentName = componentName;
	}
	/**
	 * Method for fetching child logger instance
	 * @param {string} componentName component name
	 * @returns child logger instance
	 */
	getChildLogger(componentName){
		if (!componentName || (typeof componentName !== 'string')) {
			throw Error(`Child Logger component name should be valid string ${componentName}`);
		}
		return _getChildLogger(componentName);
	}
	static getInstance(componentName) {
		if (!componentName) {
			return logger;
		}
		else {
			return _getChildLogger(componentName);
		}
	}
	static updateLogLevel(logLevel){
		Object.keys(childLoggers).forEach((x) => {
			childLoggers[x].level(logLevel);
		});
		logger.level(logLevel);
		return true;
	}
}

module.exports = Logger;