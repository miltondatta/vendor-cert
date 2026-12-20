# src/data/repositories/

Repository interfaces and their browser implementations: `Repository<T>`, `DocumentRepository<T>`, `BaseRepository`, `JsonSeedRepository`, `PersistentRepository`, `BrowserPersistenceAdapter` / `MemoryPersistenceAdapter`, `ViteJsonSeedSource` and `createRepositoryFactory`. All asynchronous and storage-independent, so an API- or database-backed implementation can replace them later. No API or database today.

See `docs/DATA_ARCHITECTURE.md` §4.
