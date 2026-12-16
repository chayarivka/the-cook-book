# Development roadmap
32 approved tickets. See the linked GitHub Issues for detailed acceptance criteria and status. T identifiers are stable and not GitHub issue numbers. Proposed dependencies below; review before execution. All tickets require relevant checks and adherence to AGENTS.md.

| ID | Task | Dependencies | GitHub Issue |
|---|---|---|---|
| T01 | Project Setup | — | [#1](https://github.com/chayarivka/the-cook-book/issues/1) |
| T02 | Backend Setup | T01 | [#2](https://github.com/chayarivka/the-cook-book/issues/2) |
| T03 | Database Setup | T02 | [#3](https://github.com/chayarivka/the-cook-book/issues/3) |
| T04 | Frontend Setup | T01,T02 | [#4](https://github.com/chayarivka/the-cook-book/issues/4) |
| T05 | Registration | T03 | [#5](https://github.com/chayarivka/the-cook-book/issues/5) |
| T06 | Authentication | T05 | [#6](https://github.com/chayarivka/the-cook-book/issues/6) |
| T07 | Authorization | T06 | [#7](https://github.com/chayarivka/the-cook-book/issues/7) |
| T08 | Auth UI | T04,T05,T06,T07 | [#8](https://github.com/chayarivka/the-cook-book/issues/8) |
| T09 | User Profile | T08 | [#9](https://github.com/chayarivka/the-cook-book/issues/9) |
| T10 | Design System | T04 | [#10](https://github.com/chayarivka/the-cook-book/issues/10) |
| T11 | Application Layout | T08,T10 | [#11](https://github.com/chayarivka/the-cook-book/issues/11) |
| T12 | Landing Page | T10,T11 | [#12](https://github.com/chayarivka/the-cook-book/issues/12) |
| T13 | PDF Feasibility | T04,T10 | [#13](https://github.com/chayarivka/the-cook-book/issues/13) |
| T14 | Category Management | T07,T11 | [#14](https://github.com/chayarivka/the-cook-book/issues/14) |
| T15 | Ingredient Catalog | T07,T11 | [#15](https://github.com/chayarivka/the-cook-book/issues/15) |
| T16 | Recipe API | T14,T15 | [#16](https://github.com/chayarivka/the-cook-book/issues/16) |
| T17 | Image Management | T16 | [#17](https://github.com/chayarivka/the-cook-book/issues/17) |
| T18 | Recipe Form | T16,T17,T10 | [#18](https://github.com/chayarivka/the-cook-book/issues/18) |
| T19 | Recipe Catalog | T16,T10 | [#19](https://github.com/chayarivka/the-cook-book/issues/19) |
| T20 | Recipe Details | T16,T17,T18,T19 | [#20](https://github.com/chayarivka/the-cook-book/issues/20) |
| T21 | Search & Filters | T19 | [#21](https://github.com/chayarivka/the-cook-book/issues/21) |
| T22 | Favorites | T19,T20,T21 | [#22](https://github.com/chayarivka/the-cook-book/issues/22) |
| T23 | Dashboard | T19,T22 | [#23](https://github.com/chayarivka/the-cook-book/issues/23) |
| T24 | Serving Calculator | T16,T20 | [#24](https://github.com/chayarivka/the-cook-book/issues/24) |
| T25 | Shopping List Generator | T24 | [#25](https://github.com/chayarivka/the-cook-book/issues/25) |
| T26 | Shopping List Management | T25 | [#26](https://github.com/chayarivka/the-cook-book/issues/26) |
| T27 | Shopping List UI | T26,T10 | [#27](https://github.com/chayarivka/the-cook-book/issues/27) |
| T28 | Recipe PDF | T13,T20,T24 | [#28](https://github.com/chayarivka/the-cook-book/issues/28) |
| T29 | UI Polish | T09,T12,T18,T21,T22,T23,T27,T28 | [#29](https://github.com/chayarivka/the-cook-book/issues/29) |
| T30 | System & Security Tests | T29 | [#30](https://github.com/chayarivka/the-cook-book/issues/30) |
| T31 | Demo Data | T30 | [#31](https://github.com/chayarivka/the-cook-book/issues/31) |
| T32 | Documentation & Cloud Readiness | T30,T31 | [#32](https://github.com/chayarivka/the-cook-book/issues/32) |

Dashboard shopping-list count can be wired against the existing schema at T23 and verified after T27. T13 is a feasibility spike, not full PDF implementation. Tests accompany each ticket, not only T30. No deployment. Review each issue's scope and measurable acceptance criteria against SPEC and ARCHITECTURE, and check its dependencies before implementation. Do not mark any ticket complete without verification and user approval.
