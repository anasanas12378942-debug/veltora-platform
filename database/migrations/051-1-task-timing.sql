BEGIN;

UPDATE tasks.daily_slots
SET start_time = CASE id
    WHEN 1 THEN TIME '11:00:00'
    WHEN 2 THEN TIME '17:00:00'
    WHEN 3 THEN TIME '23:00:00'
END,
duration_minutes = 60
WHERE id IN (1,2,3);

COMMIT;

SELECT id,start_time,duration_minutes
FROM tasks.daily_slots
ORDER BY id;