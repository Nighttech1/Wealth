from app.services.sync_guards import (
    find_destructive_key_clears,
    has_meaningful_keys,
    is_nonempty_sync_value,
)


def test_is_nonempty_sync_value():
    assert is_nonempty_sync_value("[]") is False
    assert is_nonempty_sync_value("{}") is False
    assert is_nonempty_sync_value('[{"id":"a"}]') is True


def test_has_meaningful_keys_ignores_metadata():
    assert has_meaningful_keys({"finance-demo-wipe-version": "1"}) is False
    assert has_meaningful_keys({"finance-portfolio": '[{"id":"a"}]'}) is True


def test_find_destructive_key_clears():
    existing = {"finance-portfolio": '[{"id":"a"}]'}
    assert find_destructive_key_clears(existing, {}) == []
    assert find_destructive_key_clears(existing, {"finance-portfolio": "[]"}) == [
        "finance-portfolio"
    ]
    assert find_destructive_key_clears(existing, {"finance-portfolio": '[{"id":"b"}]'}) == []
