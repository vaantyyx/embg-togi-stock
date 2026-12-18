@echo off
"%LOCALAPPDATA%\Programs\PostgreSQL\19\bin\pg_ctl.exe" -D "%LOCALAPPDATA%\togi-stock\pgdata" stop -m fast
