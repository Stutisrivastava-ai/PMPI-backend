# Data Migration Files

## Required Files

Place your migration files in this directory:

### 1. Master Configuration File
- **Filename**: Configure via environment variable `EXCEL_MASTER_FILE` (default: `excel_master.xlsx`)
- **Purpose**: Contains field mappings, attribute mappings, and database relations
- **Required Worksheets**: FIELD_MAPPING, ATTRIBUTE_MAPPING, RELATIONS

### 2. Source Data File
- **Filename**: Configure via environment variable `TASK_DATA_FILE`
- **Purpose**: Contains the actual data to be migrated (tasks, tickets, etc.)
- **Supported Formats**: Currently supports spreadsheet formats (.xlsx)
- **Future Support**: Additional formats may be supported in future versions
- **Configuration**: Set filename in `.env` file:
  ```bash
  TASK_DATA_FILE=your_actual_filename.xlsx
  ```

## File Structure
```
files/
├── excel_master.xlsx          # Configuration and mappings
├── your_data_file.xlsx        # Your source data
└── README.md                  # This file
```

## Notes
- Ensure both files are present before running migration
- Update file paths in migration scripts if using different names
- Keep backup copies of original files
- Large files (>10MB) may require additional memory allocation