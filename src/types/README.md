# src/types/

Domain types moved out of the data files in Milestone 3 (`<module>.ts`, one per data module), plus a `…Seed` shape type per JSON collection, used by the seed manifest. The data modules in `src/data/domain` re-export these types, so imports from them keep working.

Route types (`AnyRoute`, `AdminRoute`, `VRoute`, `CRoute`, `KRoute`) are still in the feature `kit.tsx` files.
