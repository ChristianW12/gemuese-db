-- Lookup tables for varieties (Sorten), genera (Gattungen) and colors (Farben).
-- COLLATE NOCASE makes the UNIQUE constraint case-insensitive, so "Rot" and "rot" cannot both exist.

CREATE TABLE varieties (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
);

CREATE TABLE genera (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
);

CREATE TABLE colors (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
);
