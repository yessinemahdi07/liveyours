-- Store city-level coordinates only after a reviewed posting supplies an explicit city.
ALTER TABLE opportunities
    ADD COLUMN location_city TEXT,
    ADD COLUMN location_latitude DOUBLE PRECISION,
    ADD COLUMN location_longitude DOUBLE PRECISION,
    ADD COLUMN location_geocoded_at TIMESTAMPTZ,
    ADD CONSTRAINT opportunities_location_city_nonempty_check
        CHECK (location_city IS NULL OR length(trim(location_city)) BETWEEN 1 AND 100),
    ADD CONSTRAINT opportunities_location_coordinate_pair_check
        CHECK ((location_latitude IS NULL) = (location_longitude IS NULL)),
    ADD CONSTRAINT opportunities_location_latitude_check
        CHECK (location_latitude IS NULL OR location_latitude BETWEEN -90 AND 90),
    ADD CONSTRAINT opportunities_location_longitude_check
        CHECK (location_longitude IS NULL OR location_longitude BETWEEN -180 AND 180),
    ADD CONSTRAINT opportunities_location_geocoded_city_check
        CHECK (location_latitude IS NULL OR location_city IS NOT NULL);

CREATE INDEX opportunities_city_location_idx
    ON opportunities (location_city, country)
    WHERE location_latitude IS NOT NULL AND location_longitude IS NOT NULL;
