# Status Column Order Script

## Environment Variables
Set the required environment variables:
```bash
export HOST=''          # Database host
export USER=''          # Database user
export PASSWORD=''      # Database password
export DB=''            # Database name
export DB_PORT=''       # Database port
```
or create .env file then update the env variables
inside scripts/status-column-order-script run npm install

## Run the Script
```bash
node index.js
npm run start
```

## Purpose
Sets status column order in project table by aggregating ticket attribute statuses grouped by project_id.


