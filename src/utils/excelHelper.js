import ExcelJS from 'exceljs';

/**
 * Excel helper functions using exceljs
 * Replacement for xlsx library to address security vulnerabilities
 */

/**
 * Create a new workbook
 * @returns {ExcelJS.Workbook}
 */
export const createWorkbook = () => {
  return new ExcelJS.Workbook();
};

/**
 * Add a sheet from JSON data
 * @param {ExcelJS.Workbook} workbook
 * @param {Array} data - Array of objects
 * @param {string} sheetName
 * @returns {ExcelJS.Worksheet}
 */
export const addSheetFromJson = (workbook, data, sheetName) => {
  const worksheet = workbook.addWorksheet(sheetName);
  
  if (data.length === 0) {
    return worksheet;
  }
  
  // Extract columns from first object
  const columns = Object.keys(data[0]).map(key => ({
    header: key,
    key: key
  }));
  
  worksheet.columns = columns;
  
  // Add rows
  data.forEach(row => {
    worksheet.addRow(row);
  });
  
  return worksheet;
};

/**
 * Write workbook to file (downloads in browser)
 * @param {ExcelJS.Workbook} workbook
 * @param {string} filename
 */
export const writeFile = async (workbook, filename) => {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  
  URL.revokeObjectURL(url);
};

/**
 * Read Excel file from ArrayBuffer
 * @param {ArrayBuffer} arrayBuffer
 * @returns {ExcelJS.Workbook}
 */
export const readFile = async (arrayBuffer) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);
  return workbook;
};

/**
 * Convert worksheet to JSON array
 * @param {ExcelJS.Worksheet} worksheet
 * @returns {Array}
 */
export const sheetToJson = (worksheet) => {
  const data = [];
  
  // Get headers from first row
  const headers = [];
  worksheet.getRow(1).eachCell((cell, colNumber) => {
    headers[colNumber - 1] = cell.value;
  });
  
  // Get data from remaining rows
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // Skip header row
    
    const rowData = {};
    row.eachCell((cell, colNumber) => {
      const header = headers[colNumber - 1];
      if (header) {
        rowData[header] = cell.value;
      }
    });
    
    data.push(rowData);
  });
  
  return data;
};

/**
 * Get sheet by name from workbook
 * @param {ExcelJS.Workbook} workbook
 * @param {string} sheetName
 * @returns {ExcelJS.Worksheet|null}
 */
export const getSheet = (workbook, sheetName) => {
  return workbook.getWorksheet(sheetName);
};

/**
 * Export multiple datasets to Excel
 * @param {Object} sheets - Object with sheet names as keys and data arrays as values
 * @param {string} filename
 */
export const exportToExcel = async (sheets, filename) => {
  const workbook = createWorkbook();
  
  Object.entries(sheets).forEach(([sheetName, data]) => {
    addSheetFromJson(workbook, data, sheetName);
  });
  
  await writeFile(workbook, filename);
};

export default {
  createWorkbook,
  addSheetFromJson,
  writeFile,
  readFile,
  sheetToJson,
  getSheet,
  exportToExcel
};
