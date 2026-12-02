-- Порядок рейтингу (spec §4): total_score DESC, last_scored_at ASC.
CREATE INDEX player_scores_rank_idx ON player_scores (total_score DESC, last_scored_at ASC);
