-- One row describes one review. Label exclusions so the counts reconcile.
CREATE TEMP TABLE classified AS
WITH parsed AS (
    SELECT u, w, try_cast(i AS INTEGER) AS i, t_history, r_history,
           try_cast(delta_t AS INTEGER) AS delta_t, try_cast(r AS INTEGER) AS r,
           regexp_full_match(i, '[0-9]+') AND regexp_full_match(delta_t, '[0-9]+')
           AND r IN ('0','1') AS valid_numbers
    FROM raw_logs
)
SELECT u, w, i, t_history, r_history, delta_t, r,
    CASE
        WHEN coalesce(trim(u),'') = '' OR coalesce(trim(w),'') = '' THEN 'missing_identity'
        WHEN NOT coalesce(valid_numbers, false) THEN 'invalid_numbers'
        WHEN i < 2 OR delta_t <= 0 THEN 'no_positive_interval'
        WHEN NOT coalesce(
            regexp_full_match(t_history, '0(,[1-9][0-9]*)*')
            AND regexp_full_match(r_history, '[01](,[01])*')
            AND length(t_history) - length(replace(t_history, ',', '')) = i - 2
            AND length(r_history) = 2 * (i - 1) - 1, false)
            THEN 'invalid_history'
        WHEN starts_with(r_history, '1') THEN 'already_known'
        ELSE 'eligible'
    END AS status
FROM parsed;
