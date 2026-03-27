# mssql-mcp

MCP server for Microsoft SQL Server. Supports both SQL Server Authentication and Windows Authentication via the native `msnodesqlv8` driver.

## Requirements

- Windows (native ODBC driver required)
- [ODBC Driver 17 or 18 for SQL Server](https://learn.microsoft.com/en-us/sql/connect/odbc/download-odbc-driver-for-sql-server)
- Node.js >= 18

## Installation

```bash
npm install
npm run build
```

## Configuration

Copy `.env.example` to `.env` and fill in your values.

### Single database — SQL Auth
```
MSSQL_SERVER=myserver
MSSQL_DATABASE=mydb
MSSQL_USER=sa
MSSQL_PASSWORD=secret
```

### Single database — Windows Auth
```
MSSQL_SERVER=myserver
MSSQL_DATABASE=mydb
MSSQL_TRUSTED_CONNECTION=true
```

### Multiple databases
```
MSSQL_MAINDB_SERVER=server1
MSSQL_MAINDB_DATABASE=main
MSSQL_MAINDB_USER=sa
MSSQL_MAINDB_PASSWORD=secret

MSSQL_REPORTDB_SERVER=server2
MSSQL_REPORTDB_DATABASE=reporting
MSSQL_REPORTDB_TRUSTED_CONNECTION=true
```

## Claude Desktop / Claude Code MCP Config

```json
{
  "mcpServers": {
    "mssql": {
      "command": "node",
      "args": ["C:/Users/achoudhary/source/repos/mssql-mcp/dist/index.js"],
      "env": {
        "MSSQL_SERVER": "your-server",
        "MSSQL_DATABASE": "your-db",
        "MSSQL_TRUSTED_CONNECTION": "true"
      }
    }
  }
}
```

## Tools

| Tool | Description |
|---|---|
| `execute_sql` | Execute any SQL query |
| `list_tables` | List tables, optionally filtered by schema |
| `get_table_schema` | Get column definitions for a table |
| `list_databases` | List configured databases and auth type |
