const ExcelJS = require('exceljs');
const Logger = require('../../Logger');
const logger = Logger.getInstance('exportUtils');

/**
 * Generate Excel file from any data (single or multiple sheets)
 * @param {Object|Array} config - Configuration object or array of sheet configs
 * @param {Array} config.data - Array of data records
 * @param {Array} config.headers - Array of column headers
 * @param {string} config.title - Report title
 * @param {string} config.sheetName - Worksheet name
 * @returns {Promise<Buffer>} Excel file buffer
 */
async function generateExcel(config) {
	try {
		const workbook = new ExcelJS.Workbook();
		const sheets = Array.isArray(config) ? config : [config];

		sheets.forEach(({ data, headers, title, sheetName = 'Report' }) => {
			const worksheet = workbook.addWorksheet(sheetName);

			// Set worksheet properties
			worksheet.properties.defaultRowHeight = 20;

			// Add title
			const titleRange = `A1:${String.fromCharCode(64 + headers.length)}1`;
			worksheet.mergeCells(titleRange);
			const titleCell = worksheet.getCell('A1');
			titleCell.value = title;
			titleCell.font = { size: 16, bold: true };
			titleCell.alignment = { horizontal: 'center' };

			// Add headers
			const headerRow = worksheet.addRow(headers);
			headerRow.font = { bold: true };
			headerRow.fill = {
				type: 'pattern',
				pattern: 'solid',
				fgColor: { argb: 'FFE0E0E0' }
			};

			// Add data rows
			data.forEach(record => {
				const rowData = headers.map((_, index) => Object.values(record)[index]);
				worksheet.addRow(rowData);
			});
		});

		return await workbook.xlsx.writeBuffer();
	} catch (err) {
		logger.error('exportUtils.js: generateExcel() error: ', err);
		throw err;
	}
}

module.exports = { generateExcel };