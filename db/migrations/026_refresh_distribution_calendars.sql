-- Fetch per-security distributions on the next broker worker cycle.
UPDATE tinvest_connections SET next_sync=now();
