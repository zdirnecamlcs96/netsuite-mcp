NetSuite SuiteQL Reference
==========================

## Item Table
All item types are stored in the single unified table: item
Do NOT use inventoryitem, assemblyitem, noninventoryitem — those are REST record type names, not SuiteQL tables.

Filter by type column:
  type = 'InvtPart'    → Inventory Item
  type = 'Assembly'    → Assembly / BOM
  type = 'NonInvtPart' → Non-Inventory Item
  type = 'Service'     → Service Item
  type = 'Kit'         → Kit / Package

Common item columns:
  id, itemid (item name/number), displayname, type,
  description, salesdescription, purchasedescription, isInactive

## Metadata Catalog
The metadata-catalog tool returns enum/list types, not table column schemas.
Do not use it to discover item table fields — use the columns listed above directly.
