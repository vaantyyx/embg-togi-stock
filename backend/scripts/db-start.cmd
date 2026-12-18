@echo off
rem Démarre PostgreSQL (installation portable de TOGI Stock)
"%LOCALAPPDATA%\Programs\PostgreSQL\19\bin\pg_ctl.exe" -D "%LOCALAPPDATA%\togi-stock\pgdata" -l "%LOCALAPPDATA%\togi-stock\postgres.log" -o "-p 5432 -c listen_addresses=localhost" start -w
