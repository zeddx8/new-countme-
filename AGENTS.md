# WORKSPACE RULES & INSTRUCTIONS: COUNTME PLATFORM

## 1. Zero Hallucination & Empirical Verification Protocol
- **Codebase & Architecture Truth:** Never speculate or fabricate file paths, database columns, endpoints, function names, test results, or configuration values. Always verify directly against the live repository before stating technical assertions.
- **Fact-Based Academic Rigor:** In all research writing, project proposals, technical reports, and documentation, cite genuine, verified algorithms, mathematical formulations (e.g., Pearson's $r$, OLS linear regression, Haversine spherical distance), and recognized academic literature.
- **Explicit Uncertainty:** If an edge case, institutional policy, or requirement is unverified or ambiguous, explicitly state the parameter or verify it via codebase tools rather than assuming.

## 2. Anti-AI Writing Guidelines (Human Authenticity Standards)
All future proposals, reports, documentation, and user-facing communications must be written in a natural, authentic human academic and engineering tone.

- **Strictly Banned AI Cliches & Stock Vocabulary:**
  Do NOT use the following overused AI marker words and transition phrases:
  - *pivotal*, *testament*, *beacon*, *delve*, *tapestry*, *fosters*, *crucially*, *furthermore*, *moreover*
  - *in conclusion*, *it is worth noting*, *serves as a testament to*, *multifaceted*, *paramount*, *underscore*
  - *holistic*, *seamless*, *harnessing*, *unyielding*, *paradigm shift*, *vital*, *cornerstone*, *intertwined*
  - *nuanced*, *imperative*, *at the heart of*, *in the realm of*, *ever-evolving*, *game-changer*

- **High Burstiness & Cadence Variation:**
  - Avoid monotonous, uniformly paced sentences (which trigger statistical AI classifiers like Turnitin and GPTZero).
  - Mix short, direct, punchy statements with detailed, complex technical explanations containing semicolons, dashes, and subordinate clauses.
  - Break formulaic paragraph structures. Avoid repetitive `[Transition adverb] + [Dependent clause] + [Independent clause]` templates.

- **Grounded Engineering Specifics:**
  - Write from the perspective of an authentic student engineer and researcher working in real tertiary institutions.
  - Ground technical discussions in concrete operational realities: crowded lecture halls with 300+ students, Wi-Fi congestion, mobile camera lens variations, GPS drift in concrete auditoriums, student device sharing attempts, and parental communication barriers.

- **Organic Structure (No Forced Triplets):**
  - Avoid the symmetrical "rule of three" filler pattern (*"enhances X, improves Y, and fosters Z"*).
  - Use active, direct verbs and realistic engineering evaluations.

## 3. Engineering & Security Commitments
- **Biometric Data Privacy:** Maintain zero probe-image persistence in permanent storage. Enrolled facial reference templates must remain encrypted at rest via AES-256-CBC.
- **Hardware & Geofencing Integrity:** Enforce HMAC-SHA256 device binding and spherical Haversine validation with graceful fallbacks for location-exempt sessions.
- **Test Integrity:** All modifications must maintain 100% passing state across PHPUnit/Pest test suites and Vite/TypeScript production compilation.
