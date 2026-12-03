-- +goose Up
-- Expand the existing natural-key namespace without changing any column or the
-- kb_items compatibility view. Existing grammar/topic rows remain valid and old
-- readers/writers keep their eight-column shape during the blue-green rollout.
ALTER TABLE learning_knowledge_items
    DROP CONSTRAINT kb_items_kind_check,
    ADD CONSTRAINT kb_items_kind_check CHECK (kind IN ('grammar', 'topic', 'lexeme')),
    ADD CONSTRAINT learning_knowledge_items_lexeme_skill_check
        CHECK (kind <> 'lexeme' OR skill = 'vocabulary'),
    ADD CONSTRAINT learning_knowledge_items_id_kind_unique UNIQUE (id, kind);

-- Protect lexical identity without affecting the old application's no-op
-- upsert. A legacy topic cannot be silently repurposed as a lexical sense.
-- +goose StatementBegin
CREATE FUNCTION learning_guard_lexical_identity() RETURNS trigger AS $$
BEGIN
    IF (OLD.kind = 'lexeme' OR NEW.kind = 'lexeme') AND
       (NEW.id IS DISTINCT FROM OLD.id OR NEW.language IS DISTINCT FROM OLD.language OR
        NEW.key IS DISTINCT FROM OLD.key OR NEW.kind IS DISTINCT FROM OLD.kind OR
        NEW.skill IS DISTINCT FROM OLD.skill) THEN
        RAISE EXCEPTION 'lexical knowledge identity cannot be reassigned';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd
CREATE TRIGGER learning_guard_lexical_identity
    BEFORE UPDATE OF id, language, key, kind, skill ON learning_knowledge_items
    FOR EACH ROW EXECUTE FUNCTION learning_guard_lexical_identity();

-- Provenance is deliberately separate from the legacy item row. It records the
-- draft seed's identity anchor, not accepted answer keys or assessment evidence.
CREATE TABLE learning_lexical_sources (
    item_id uuid NOT NULL,
    item_kind text NOT NULL DEFAULT 'lexeme' CHECK (item_kind = 'lexeme'),
    explanation_language text NOT NULL CHECK (btrim(explanation_language) <> ''),
    source_topic_key text NOT NULL CHECK (btrim(source_topic_key) <> ''),
    source_word text NOT NULL CHECK (btrim(source_word) <> ''),
    source_translation text NOT NULL CHECK (btrim(source_translation) <> ''),
    sense_context text NOT NULL CHECK (btrim(sense_context) <> ''),
    lexicon_version text NOT NULL CHECK (btrim(lexicon_version) <> ''),
    PRIMARY KEY (item_id, explanation_language),
    FOREIGN KEY (item_id, item_kind) REFERENCES learning_knowledge_items(id, kind)
);

-- +goose Down
-- Never silently discard imported identities or their provenance. A rollback is
-- possible only before any lexical data is written, after stopping new writers.
-- Lock both relations before checking so a concurrent import cannot commit
-- between the guard and DROP TABLE.
LOCK TABLE learning_knowledge_items, learning_lexical_sources IN ACCESS EXCLUSIVE MODE;
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM learning_lexical_sources)
       OR EXISTS (SELECT 1 FROM learning_knowledge_items WHERE kind = 'lexeme') THEN
        RAISE EXCEPTION 'cannot roll back lexical identities while lexical data exists';
    END IF;
END $$;
-- +goose StatementEnd
DROP TABLE learning_lexical_sources;
DROP TRIGGER learning_guard_lexical_identity ON learning_knowledge_items;
DROP FUNCTION learning_guard_lexical_identity();
ALTER TABLE learning_knowledge_items
    DROP CONSTRAINT learning_knowledge_items_id_kind_unique,
    DROP CONSTRAINT learning_knowledge_items_lexeme_skill_check,
    DROP CONSTRAINT kb_items_kind_check,
    ADD CONSTRAINT kb_items_kind_check CHECK (kind IN ('grammar', 'topic'));
