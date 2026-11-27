# Working on Ayuvox

Keep all patient examples synthetic. Build the three app workspaces around one confirmed conversation, one evidence chain and patient-verified resolution. Keep client assets under app/ and the browser-safe voice allowlist in scripts/assets.mjs. Never expose provider or Supabase service credentials to client bundles.

Read docs/ARCHITECTURE.md for ownership and HTTP contracts, docs/DATABASE.md before changing persistence or policy, and docs/VOICE.md before changing voice providers. Changes to a clinical or case action must maintain consent, actor, evidence and protocol scope. Exercise the complete workflow with npm test and tests/http.mjs. Report physical-device, provider and hosting verification separately.
