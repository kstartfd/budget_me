-- name: InsertLexicalKnowledgeItem :execrows
INSERT INTO learning_knowledge_items (id, language, key, kind, skill, cefr_level, unit, created_at)
VALUES ($1, $2, $3, 'lexeme', 'vocabulary', $4, $5, $6)
ON CONFLICT (language, key) DO NOTHING;

-- name: LockKnowledgeItemByKey :one
SELECT * FROM learning_knowledge_items WHERE language = $1 AND key = $2 FOR UPDATE;

-- name: InsertLexicalSource :exec
INSERT INTO learning_lexical_sources (
    item_id, explanation_language, source_topic_key, source_word,
    source_translation, sense_context, lexicon_version
) VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: GetLexicalSource :one
SELECT * FROM learning_lexical_sources WHERE item_id = $1 AND explanation_language = $2;
