-- The API and the bank worker run in different processes. Track committed changes
-- to each input separately, so a long-running broker import cannot block SMS writes.
CREATE TABLE IF NOT EXISTS wealth_balance_read_revisions (
    source_table text PRIMARY KEY,
    revision bigint NOT NULL
);

CREATE OR REPLACE FUNCTION mark_wealth_balance_input_changed()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE wealth_balance_read_revisions SET revision = txid_current()
    WHERE source_table = TG_TABLE_NAME AND revision <> txid_current();
    RETURN NULL;
END
$$;

DO $$
DECLARE source text;
BEGIN
    FOREACH source IN ARRAY ARRAY['sms_events','tinvest_accounts','tinvest_movements',
        'wealth_broker_daily','wealth_source_links','wealth_broker_goals','wealth_historical_fx'] LOOP
        INSERT INTO wealth_balance_read_revisions VALUES (source, txid_current()) ON CONFLICT DO NOTHING;
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=source::regclass AND tgname='wealth_balance_changed') THEN
            EXECUTE format('CREATE TRIGGER wealth_balance_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON %I
                            FOR EACH STATEMENT EXECUTE FUNCTION mark_wealth_balance_input_changed()',source);
        END IF;
    END LOOP;
END
$$;
