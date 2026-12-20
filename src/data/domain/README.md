# src/data/domain/

The data modules the screens import (former `data.ts` files): helpers, derived views and re-exported types. Since Milestone 3 their sample datasets are not literals: each is read with `dataset('<collection>')` from the data loaded at start-up (`src/services/dataInitialization.ts`).
