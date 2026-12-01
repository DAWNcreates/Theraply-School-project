-- Extensions required by later phases (see docs/BRIEF.md section 2.2).
--   vector      personal RAG and semantic matching (Phase 10)
--   btree_gist  appointment exclusion constraint against double booking (Phase 4)
--   pg_trgm     in-conversation search (Phase 5, subject to ADR-0003)
create extension if not exists vector;
create extension if not exists btree_gist;
create extension if not exists pg_trgm;
