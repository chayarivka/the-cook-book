# Development roadmap
32 approved tickets. Detailed acceptance criteria and status will live in GitHub Issues; issue links are pending repository creation. T identifiers are stable and not GitHub issue numbers. Proposed dependencies below; review before execution. All tickets require relevant checks and adherence to AGENTS.md.

| ID | Task | Dependencies |
|---|---|---|
| T01 | Project Setup | — |
| T02 | Backend Setup | T01 |
| T03 | Database Setup | T02 |
| T04 | Frontend Setup | T01,T02 |
| T05 | Registration | T03 |
| T06 | Authentication | T05 |
| T07 | Authorization | T06 |
| T08 | Auth UI | T04,T05,T06,T07 |
| T09 | User Profile | T08 |
| T10 | Design System | T04 |
| T11 | Application Layout | T08,T10 |
| T12 | Landing Page | T10,T11 |
| T13 | PDF Feasibility | T04,T10 |
| T14 | Category Management | T07,T11 |
| T15 | Ingredient Catalog | T07,T11 |
| T16 | Recipe API | T14,T15 |
| T17 | Image Management | T16 |
| T18 | Recipe Form | T16,T17,T10 |
| T19 | Recipe Catalog | T16,T10 |
| T20 | Recipe Details | T16,T17,T19 |
| T21 | Search & Filters | T19 |
| T22 | Favorites | T19,T20 |
| T23 | Dashboard | T19,T22 |
| T24 | Serving Calculator | T16,T20 |
| T25 | Shopping List Generator | T24 |
| T26 | Shopping List Management | T25 |
| T27 | Shopping List UI | T26,T10 |
| T28 | Recipe PDF | T13,T20,T24 |
| T29 | UI Polish | T09,T12,T18,T21,T22,T23,T27,T28 |
| T30 | System & Security Tests | T29 |
| T31 | Demo Data | T30 |
| T32 | Documentation & Cloud Readiness | T30,T31 |

Dashboard shopping-list count can be wired against the existing schema at T23 and verified after T27. T13 is a feasibility spike, not full PDF implementation. Tests accompany each ticket, not only T30. No deployment. Before creating issues, derive each issue's scope and measurable acceptance criteria from SPEC and ARCHITECTURE, review dependencies, and link it here. Do not mark any ticket complete without verification and user approval.
