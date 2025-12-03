# Excel Data Migration Tool

## Overview
This tool migrates task/ticket data from Excel files into the PMPI database system. It supports complex field mappings, attribute transformations, user lookups, and maintains parent-child relationships.

## Prerequisites

### Database Requirements
Before running the migration, ensure these entities exist in your database:

#### 1. Project
- Must exist in `projects` table
- Project name must match `PROJECT_NAME` environment variable

#### 2. Space
- Must exist in `spaces` table  
- Space name must match `SPACE_NAME` environment variable
- Project must be associated with this space

#### 3. Users
- **Creator User**: Email must match `CREATOR_EMAIL` environment variable
- **Reporter User**: Email must match `REPORTER_EMAIL` environment variable
- **Additional Users**: Any users referenced in Excel data should exist

#### 4. Default Attributes
The system will create these if they don't exist:
- **Priority**: Medium (default)
- **Status**: To Do (default)  
- **Type**: Task (default)

### System Requirements
- Node.js 16+ 
- PostgreSQL database
- Excel files (.xlsx format)

## Environment Variables

Create a `.env` file in `/pmpi-api/scripts/data-migration/` with:

```bash
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=pmpi_db
DB_USERNAME=your_username
DB_PASSWORD=your_password
DB_DIALECT=postgres
DB_LOGGING=false

# Application Configuration
PORT=3000
JWT_SECRET=your_jwt_secret

# Migration-Specific Variables
PROJECT_NAME=Your Project Name
SPACE_NAME=Your Space Name
CREATOR_EMAIL=creator@example.com
REPORTER_EMAIL=reporter@example.com

# Migration File Paths
EXCEL_MASTER_FILE=excel_master.xlsx
TASK_DATA_FILE=your_data_file.xlsx

```

## Excel Master File Structure

### File Location
Place your Excel master file in: `/pmpi-api/scripts/data-migration/files/excel_master.xlsx`

### Required Worksheets

#### 1. FIELD_MAPPING Worksheet
Maps Excel columns to database fields.

**Columns:**
- **A: SourceColumn** - Comma-separated Excel column names
- **B: DestinationColumn** - Database field name
- **C: Table** - Target database table
- **D: DataType** - Field data type
- **E: Mandatory** - "Yes" or "No"

**Example:**
```
SourceColumn          | DestinationColumn | Table   | DataType | Mandatory
Task ID,ID,Ticket ID  | id               | tickets | string   | Yes
Title,Summary         | title            | tickets | string   | Yes
Description,Details   | description      | tickets | string   | No
Priority,Pri          | priority_id      | tickets | string   | No
Status,State          | status_id        | tickets | string   | No
Type,Category         | type_id          | tickets | string   | No
Assignee,Assigned To  | assignee         | tickets | string   | No
Reporter,Created By   | reporter         | tickets | string   | No
Start Date,Begin      | start_date       | tickets | date     | No
End Date,Due Date     | end_date         | tickets | date     | No
Labels,Tags           | labels           | tickets | string   | No
Checklist,Tasks       | checklist        | tickets | jsonb    | No
Comments,Notes        | comment          | tickets | string   | No
Parent ID,Parent      | parent_ticket_id | tickets | string   | No
Created At,Date       | created_at       | tickets | date     | No
Created By,Author     | changed_by       | tickets | string   | No
```

#### 2. ATTRIBUTE_MAPPING Worksheet
Maps Excel attribute values to database values.

**Columns:**
- **A: ExportValue** - Comma-separated source values
- **B: Category** - Attribute category (priority/status/type)
- **C: MappedTo_DB_Name** - Target database value

**Example:**
```
ExportValue           | Category | MappedTo_DB_Name
Critical,Urgent,High  | priority | Critical
Medium,Normal         | priority | Medium
Low,Minor            | priority | Low
1,2,3                | priority | Low,Medium,High
To Do,Open,New       | status   | To Do
In Progress,Active   | status   | In Progress
Done,Closed,Complete | status   | Done
Bug,Defect           | type     | Bug
Task,Story           | type     | Task
Epic,Feature         | type     | Epic
```

#### 3. RELATIONS Worksheet
Defines database table relationships for lookups.

**Columns:**
- **A: Parent Table** - Parent table name
- **B: Child Table** - Child table name  
- **C: Foreign Key Column** - Foreign key in child table
- **D: Reference Column** - Referenced column in parent table
- **E: Lookup Field** - Field(s) used for lookups

**Example:**
```
Parent Table      | Child Table    | Foreign Key Column | Reference Column | Lookup Field
ticket_attributes | tickets        | priority_id        | id              | name
ticket_attributes | tickets        | status_id          | id              | name
ticket_attributes | tickets        | type_id            | id              | name
projects         | tickets        | project_id         | id              | name
users            | tickets        | reporter_id        | id              | first_name,last_name
users            | tickets        | created_by         | id              | first_name,last_name
users            | ticket_users   | user_id            | id              | first_name,last_name
users            | ticket_comments| user_id            | id              | first_name,last_name
tickets          | ticket_history | ticket_id          | id              | id
```

## Task Data File

### File Location
Place your task data Excel file in: `/pmpi-api/scripts/data-migration/files/your_data.xlsx`

Update the file path in `/pmpi-api/scripts/data-migration/index.js`:
```javascript
const tasksFilePath = path.join(__dirname, 'files', 'your_data.xlsx');
```

### Data Format Requirements

#### Supported Data Types

**Dates:**
- `9/9/2025, 11:15:36 AM GMT+5:30`
- `10/09/2025`
- `2025-09-10`

**Comments:**
- Simple string: `"This is a comment"`
- JSON array: `[{"text": "comment 1", "by": "user@example.com", "date": "9/4/2025"}]`

**Checklists:**
- Semicolon-separated: `"Task 1; Task 2; Task 3"`
- JSON format: `{"Checklist": ["Task 1", "Task 2"]}`
- JSON object: `[{"text": "Task 1"}, {"text": "Task 2"}]`

**Users:**
- Email format: `user@example.com`
- Name format: `John Doe`
- Array format: `["John Doe", "Jane Smith"]`
- Comma-separated: `"John Doe, Jane Smith"`

**Labels:**
- Comma-separated: `"bug, urgent, frontend"`
- Array format: `["bug", "urgent", "frontend"]`
- Semicolon-separated: `"bug; urgent; frontend"`

**Attributes (Priority/Status/Type):**
- String values: `"High"`, `"In Progress"`, `"Bug"`
- Numeric values: `1`, `2`, `3` (with mapping)

## How Excel Master Sheet Values Are Used

### FIELD_MAPPING Usage
- **SourceColumn**: Script searches for these column names in your data Excel file (case-insensitive)
- **DestinationColumn**: Maps to database field names in ticket insertion queries
- **Table**: Currently used for documentation
- **DataType**: Determines how values are processed:
  - `string`: Trimmed and cleaned
  - `date`: Converted using toDateObject() function
  - `jsonb`: Processed as JSON (for checklists)
- **Mandatory**: If "Yes", script will fail if column not found in data file

### ATTRIBUTE_MAPPING Usage
- **ExportValue**: Script looks for these exact values in your Excel data
- **Category**: Must match attribute categories (priority/status/type)
- **MappedTo_DB_Name**: Value stored in database (creates new attribute if doesn't exist)

**Example Flow:**
```
Excel Value: "Urgent" → Category: "priority" → DB Value: "Critical"
Excel Value: "1" → Category: "priority" → DB Value: "Low"
```

### RELATIONS Usage
- **Parent Table**: Source table for lookups (users, ticket_attributes, projects)
- **Child Table**: Target table for foreign keys (tickets, ticket_users, etc.)
- **Foreign Key Column**: Field in child table that stores the ID
- **Reference Column**: Usually "id" - the primary key being referenced
- **Lookup Field**: Field(s) used to find records (name, email, first_name,last_name)

**Example Flow:**
```
User Lookup: "John Doe" → users table → first_name,last_name → returns user.id
Attribute Lookup: "High" → ticket_attributes → name → returns attribute.id
```

## Step-by-Step Script Execution Flow

### Phase 1: Initialization & Validation
1. **Load Environment Variables**
   - Validates required env vars (PROJECT_NAME, SPACE_NAME, etc.)
   - Establishes database connection

2. **Load Excel Master File**
   - Reads `excel_master.xlsx` from files/ directory
   - Parses FIELD_MAPPING → creates field mappings array
   - Parses ATTRIBUTE_MAPPING → creates attribute mapping object
   - Parses RELATIONS → creates relations configuration

3. **Validate Critical Entities**
   - Looks up Project by PROJECT_NAME
   - Looks up Space by SPACE_NAME
   - Looks up Creator by CREATOR_EMAIL
   - Looks up Reporter by REPORTER_EMAIL
   - **Script fails if any missing**

### Phase 2: Data File Processing
4. **Load Task Data File**
   - Opens your data Excel file (first worksheet)
   - Reads headers and converts to lowercase
   - Builds effective mapping (Excel columns → DB fields)

5. **Validate Mandatory Fields**
   - Checks if all mandatory fields from FIELD_MAPPING are present
   - **Script fails if mandatory fields missing**

6. **Collect Attribute Values**
   - Scans all data rows to find unique attribute values
   - Collects priority, status, type, and label values
   - Converts to proper case for consistency

### Phase 3: Attribute Management
7. **Fetch Existing Attributes**
   - Queries database for existing attributes by category
   - Applies attribute mapping (Excel values → DB values)
   - Creates lookup maps (attribute_name → attribute_id)

8. **Create Missing Attributes**
   - Identifies attributes that don't exist in database
   - Bulk inserts new attributes with mapped names
   - Updates lookup maps with new attribute IDs

### Phase 4: Data Processing & Sorting
9. **Optional Chronological Sorting**
   - If `created_at` field is mapped:
     - Extracts all data rows
     - Sorts by creation date (earliest first)
     - Creates temporary worksheet with sorted data
     - **Console**: "Sorting X tasks by created_at field"
   - If no `created_at` field:
     - **Console**: "No created_at field found - processing without sorting"

10. **Process Each Task Row**
    - **Field Mapping**: Maps Excel columns to database fields
    - **Data Type Conversion**: Applies string/date/jsonb conversions
    - **Special Field Handling**:
      - Assignee: Takes first from comma-separated list
      - Created By: Stores for later user lookup
      - Comments: Extracts text and commenter from JSON/string
      - Checklists: Converts to standardized JSON format
    - **Attribute Resolution**: Maps values using ATTRIBUTE_MAPPING
    - **ID Normalization**: Converts all IDs to strings
    - **Parent ID Cleanup**: Handles null/empty parent references

### Phase 5: Database Insertion
11. **Initialize User Cache**
    - Creates UserIdCache for efficient user lookups
    - Uses RELATIONS config for user table queries

12. **Dependency Resolution Loop**
    - Processes tasks in dependency order
    - **For each task**:
      - Skips if parent not yet created
      - Resolves user IDs (creator, reporter, assignee)
      - Inserts main ticket record
      - Collects assignee data for batch processing
      - Collects comment data for batch processing
      - Collects history data for batch processing
      - **Console**: "✓ Inserted task ID X as ticket ID Y"

13. **Handle Dependency Cycles**
    - If no progress made in loop iteration:
      - **Console**: "Stuck in processing due to dependency cycle"
      - Lists remaining tickets with dependencies
      - Breaks loop to prevent infinite processing

### Phase 6: Batch Processing & Cleanup
14. **Batch Process Related Data**
    - **Console**: "Processing batch assignees, comments, and history..."
    - **Parallel execution** of three operations:
      - Batch insert all ticket assignees
      - Batch insert all initial comments
      - Batch insert all history records
    - **Console**: "Batch processing completed: X assignees, Y comments, Z history records"

15. **Update Ticket Sequence**
    - Updates project's last_ticket_number

16. **Final Statistics**
    - **Console**: "Total tickets processed: X"
    - **Console**: "Successfully inserted: Y"
    - **Console**: "Failed inserts: Z"
    - Lists specific failure reasons for debugging

17. **Resource Cleanup**
    - Removes temporary sorted worksheet (if created)
    - Closes database connection

## Processing Logic Details

### Field Processing Order
1. **Field Mapping**: Maps Excel columns to database fields using FIELD_MAPPING
2. **Data Type Conversion**: Converts values based on DataType column
3. **Attribute Mapping**: Maps attribute values using ATTRIBUTE_MAPPING
4. **User Lookup**: Resolves user names/emails using RELATIONS config
5. **Relationship Resolution**: Handles parent-child ticket relationships

### Default Values
- **Priority**: Medium (if not specified or invalid)
- **Status**: To Do (if not specified or invalid)
- **Type**: Task (if not specified or invalid)
- **Reporter**: Uses `REPORTER_EMAIL` if not specified
- **Creator**: Uses `CREATOR_EMAIL` if not specified
- **Assignee**: Uses creator if not specified (ensures all tickets are assigned)
- **Comment Attribution**: Uses assignee if commenter not specified, creator as final fallback

### Fallback Logic

#### User Resolution
1. Try exact email match
2. Try name-based lookup (first_name, last_name)
3. Fall back to environment variable users
4. Use creator as final fallback

#### Comment Attribution
1. Use `by` field from JSON comment if present
2. Use assignee if `by` field not provided
3. Use creator from environment as final fallback

#### Checklist Completion
- **Completed (true)**: All checklist items marked as completed for tickets with status other than "To Do" and "In Progress"
- **Incomplete (false)**: All checklist items marked as incomplete for tickets with status "To Do" or "In Progress"
- **Status-based logic**: Checklist completion is automatically determined by the ticket's final status after attribute mapping

### Chronological Processing
If `created_at` field is mapped:
- Tasks are sorted by creation date
- Parents (created earlier) processed before children
- Improves dependency resolution success rate

## File Structure

```
pmpi-api/scripts/data-migration/
├── files/
│   ├── excel_master.xlsx          # Master configuration file
│   └── your_data.xlsx             # Your task data file
├── .env                           # Environment variables
├── index.js                       # Entry point script
├── excel-migration-script.js      # Main migration logic
├── migration-utils.js             # Utility functions
├── package.json                   # Dependencies
└── README.md                      # This file
```

## Running the Migration

### 1. Navigate to Migration Directory
```bash
cd pmpi-api/scripts/data-migration
```

### 2. Prepare Files
- Place `excel_master.xlsx` in `files/` directory
- Place your data file in `files/` directory
- Configure file names in `.env` if different:
  ```bash
  EXCEL_MASTER_FILE=your_master_file.xlsx
  TASK_DATA_FILE=your_data_file.xlsx
  ```

### 3. Set Environment Variables
- Create `.env` file with required variables
- Ensure database entities exist (project, space, users)

### 4. Run Migration
```bash
node index.js excel-migration-script
```

### 5. Monitor Progress
The script will output:
- Configuration validation
- Sorting status (if applicable)
- Processing progress
- Success/failure counts
- Error details for failed records

## Troubleshooting

### Common Issues

**Missing Entities:**
```
Error: Critical entities missing: Project: MyProject, Creator: user@example.com
```
**Solution**: Create missing project, space, or users in database

**Field Mapping Errors:**
```
Error: Missing mandatory fields: title,priority_id
```
**Solution**: Add missing field mappings to FIELD_MAPPING worksheet

**Attribute Mapping Issues:**
```
Warning: Missing attribute ID for priority 'urgent', row 45
```
**Solution**: Add mapping for 'urgent' in ATTRIBUTE_MAPPING worksheet

**Date Format Issues:**
```
Warning: Invalid date format in row 23
```
**Solution**: Ensure dates match supported formats

### Performance Tips
- **Large Files**: Process in batches of 1000-2000 records
- **Memory Usage**: Monitor memory for files >5MB
- **Database**: Ensure proper indexing on lookup fields
- **Sorting**: Expect 15-30% overhead when using created_at sorting
- **Batch Processing**: Assignees, comments, and history are processed in parallel batches for optimal performance

### Validation Steps
1. **Pre-Migration**: Verify all required entities exist
2. **Test Run**: Process small sample first
3. **Data Validation**: Check attribute mappings work correctly
4. **Relationship Check**: Verify parent-child relationships resolve
5. **User Attribution**: Confirm comments/assignments use correct users
