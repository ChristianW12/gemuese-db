-- New field type 'months': any number of months of the year, e.g. for sowing times.
-- The value is a sorted list of month numbers such as '2,3,4' or '1,11,12'.
--
-- A changed CHECK needs a new column. A table rebuild would trigger ON DELETE CASCADE
-- and delete the options, values and label links of all columns.
ALTER TABLE attribute_definitions ADD COLUMN field_kind TEXT NOT NULL DEFAULT 'text'
    CHECK (field_kind IN ('text', 'number', 'date', 'boolean', 'select', 'months'));
UPDATE attribute_definitions SET field_kind = field_type;
ALTER TABLE attribute_definitions DROP COLUMN field_type;
ALTER TABLE attribute_definitions RENAME COLUMN field_kind TO field_type;
