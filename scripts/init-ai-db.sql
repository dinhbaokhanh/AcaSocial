\getenv ai_database STEP7_DB_NAME
\getenv ai_user STEP7_DB_USERNAME
\getenv ai_password STEP7_DB_PASSWORD

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'ai_user', :'ai_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'ai_user')\gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'ai_database', :'ai_user')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'ai_database')\gexec
