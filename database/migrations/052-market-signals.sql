BEGIN;

ALTER TABLE market.signals
ADD COLUMN IF NOT EXISTS candle_closed_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS
market_signal_candle_unique
ON market.signals(
    asset_id,
    timeframe,
    candle_closed_at
)
WHERE candle_closed_at IS NOT NULL;

CREATE OR REPLACE FUNCTION market.record_demo_signal(
    p_symbol TEXT,
    p_timeframe TEXT,
    p_direction TEXT,
    p_price NUMERIC,
    p_score NUMERIC,
    p_indicators JSONB,
    p_explanation TEXT,
    p_closed_at TIMESTAMPTZ
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_asset UUID;
    v_id UUID;
    v_duration INTERVAL;
BEGIN

    IF p_timeframe IS NULL OR
       p_timeframe NOT IN ('M15','H1','H4','D1') OR
       p_direction IS NULL OR
       p_direction NOT IN ('BUY','SELL','NEUTRAL') OR
       p_price IS NULL OR p_price<=0 OR
       p_score IS NULL OR p_score<0 OR p_score>100 OR
       p_closed_at IS NULL OR p_closed_at>clock_timestamp() OR
       p_closed_at<clock_timestamp()-INTERVAL '1 day' OR
       p_indicators IS NULL OR
       jsonb_typeof(p_indicators)<>'object' OR
       octet_length(p_indicators::text)>20000 OR
       p_explanation IS NULL OR
       length(p_explanation)>4000 THEN

        RAISE EXCEPTION 'INVALID SIGNAL';

    END IF;

    SELECT id INTO v_asset
    FROM market.assets
    WHERE symbol=p_symbol AND enabled=TRUE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'INVALID ASSET';
    END IF;

    v_duration:=CASE p_timeframe
        WHEN 'M15' THEN INTERVAL '15 minutes'
        WHEN 'H1' THEN INTERVAL '1 hour'
        WHEN 'H4' THEN INTERVAL '4 hours'
        WHEN 'D1' THEN INTERVAL '1 day'
    END;

    INSERT INTO market.signals(
        asset_id,
        direction,
        timeframe,
        reference_price,
        confidence_score,
        explanation,
        indicators,
        is_simulation,
        candle_closed_at,
        expires_at
    )
    VALUES(
        v_asset,
        p_direction,
        p_timeframe,
        p_price,
        p_score,
        p_explanation,
        p_indicators,
        TRUE,
        p_closed_at,
        clock_timestamp()+v_duration
    )
    ON CONFLICT(
        asset_id,timeframe,candle_closed_at
    )
    WHERE candle_closed_at IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN

        SELECT id INTO v_id
        FROM market.signals
        WHERE asset_id=v_asset
          AND timeframe=p_timeframe
          AND candle_closed_at=p_closed_at;

    END IF;

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION market.demo_signal_history(
    p_symbol TEXT,
    p_timeframe TEXT
)
RETURNS TABLE(
    direction TEXT,
    reference_price NUMERIC,
    confidence_score NUMERIC,
    created_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
    SELECT
        s.direction,
        s.reference_price,
        s.confidence_score,
        s.created_at
    FROM market.signals s
    JOIN market.assets a ON a.id=s.asset_id
    WHERE a.symbol=p_symbol
      AND s.timeframe=p_timeframe
      AND s.is_simulation=TRUE
    ORDER BY s.created_at DESC,s.id
    LIMIT 30;
$$;

REVOKE ALL ON FUNCTION
market.record_demo_signal(
    TEXT,TEXT,TEXT,NUMERIC,NUMERIC,JSONB,TEXT,TIMESTAMPTZ
)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
market.demo_signal_history(TEXT,TEXT)
FROM PUBLIC;

GRANT USAGE ON SCHEMA market TO veltora_app;

GRANT EXECUTE ON FUNCTION
market.record_demo_signal(
    TEXT,TEXT,TEXT,NUMERIC,NUMERIC,JSONB,TEXT,TIMESTAMPTZ
)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
market.demo_signal_history(TEXT,TEXT)
TO veltora_app;

COMMIT;