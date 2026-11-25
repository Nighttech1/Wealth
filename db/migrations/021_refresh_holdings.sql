-- Refresh existing snapshots with instrument names and available cash after upgrade.
UPDATE tinvest_connections SET next_sync = now();
