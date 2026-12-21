# MVP decisions

These decisions apply to the local demo. Track later changes in [Production upgrades](PRODUCTION_UPGRADES.md).

| ID | Decision | Implementation check |
| --- | --- | --- |
| D1 | Keep both meanings of all 16 reused IDs. | Identify checks by document, page and ID in the [matrix](TRACEABILITY.md). |
| D2 | Treat PR-LED-06 on S43 as a documentation error. | Implement PR-LED-01 through 05. No sixth requirement. |
| D3 | Include organization management and suspension, reporting settings, platform configuration and controlled audit exports. | Define the additional API contracts, permissions and audit fields before implementing these features. |
| D4 | Accept CSV and JSON file uploads up to 10 MB and direct JSON requests up to 1 MB. | Test both boundaries and the 25,000-row batch cap. |
| D5 | Admin-created employees receive a system-generated temporary password via manual handoff. No email service in the demo. | Require a password change before any business page or API access. Reject the temporary password after reset. Organization founders choose their own password at registration. |
| D6 | Every manual classification, reclassification and exclusion requires a predefined reason. Notes are optional except for Other. | Reject missing reasons and blank Other notes in the UI and API. Apply a shared bulk reason to each affected transaction with actor, time and before/after history. Preserve atomic bulk behavior and one linked bulk audit event. |
| D7 | The demo uses admin@carbonledger.test. Illustrative factors start on 1 January 2026. All simulated projects begin with zero prior usage. | Verify all seven start dates and match issued tonnes to opening inventory on creation. Reruns must preserve subsequent changes. |
