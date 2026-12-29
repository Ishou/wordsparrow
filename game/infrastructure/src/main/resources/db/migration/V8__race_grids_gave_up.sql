-- A racer may give up until the next race (ADR-0133). Additive: the previous version ignores it.
ALTER TABLE race_grids ADD COLUMN gave_up BOOLEAN NOT NULL DEFAULT FALSE;
