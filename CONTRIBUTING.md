# Reporting issues

Search existing issues before [opening a report](https://github.com/jaymunro/solar-shade-flow-card/issues/new/choose).

| Report | Use it when |
| --- | --- |
| Bug | A supported feature gives the wrong result, fails to load or regressed. |
| Enhancement | You want a new capability or an improvement to how an existing feature works. |
| Support | You need help installing or configuring the card, or you are unsure whether the behaviour is a bug. |

For a bug, the fastest route to a fix is a small, repeatable example with the installed card and Home Assistant versions, the viewing device, and the expected and actual results. If the issue only happens with your setup, use a small redacted card configuration or describe the relevant objects, settings or sensor readings. Screenshots are especially helpful for layout issues. Keep credentials, precise locations, private Home Assistant URLs and full diagnostic dumps out of public issues.

## Triage

- Check for an existing report and confirm the category. Support requests use GitHub's `question` label and can be reclassified if the evidence shows a card bug.
- For a bug, try the smallest reproduction in the demo or a test editor. Ask for the specific missing evidence if it cannot be reproduced yet.
- Validate a fix and link the issue in the change. Keep device-specific reports open until the affected setup is verified when it cannot be reproduced locally.
- For enhancements, clarify the desired outcome and affected use cases before deciding on scope. For support, point to the relevant setup instructions and explain the next diagnostic step.
