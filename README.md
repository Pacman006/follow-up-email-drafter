# Follow-up Email Drafter

Google Apps Script reads the reply status maintained in a Google Sheet and saves personalized follow-ups in Gmail Drafts. You review each draft and decide whether to send it.

## Demo

![Demo showing three fictional Leads rows, the generated Gmail draft to maya.chen@example.com, and the Apps Script second-run log reporting Created 0 Gmail draft(s).](docs/follow-up-demo.png)

The demo recreates the live workflow using sample data. The first run created **17 drafts**, the second created **0**, and **no emails were sent**.

## Set up and run

1. Import [sample-leads.csv](sample-leads.csv) into a Google Sheet and name the tab `Leads`. Keep the six headers in row 1, in columns A through F. Use Sheets dates or `YYYY-MM-DD` text for `Last contacted`.
2. In the sheet, open **Extensions → Apps Script**. Replace the default script with [Code.gs](Code.gs) and save.
3. Select **createFollowUpDrafts** and click **Run**. Complete Google's authorization prompt. Drafts appear in the Gmail account running the script.
4. Check Gmail Drafts and the new **Follow-up status** column. Run again without editing the sample rows and check that the execution log reports zero new drafts. The exact first-run count depends on the current time and the sheet's time zone.

## What the functions do

- **`createFollowUpDrafts`** Reads the Leads tab, checks for `No` in the Replied column and a contact time strictly more than 72 hours ago, then creates a draft and records `Draft made (YYYY-MM-DD)`. It skips incomplete rows and remembers previously handled email addresses across rows and runs. The sheet lock prevents overlapping runs from creating drafts at the same time.
- **`textValue_`** Converts a cell value to text and trims spaces around it.
- **`contactTime_`** Reads a Sheets date or parses ISO date text in the sheet's time zone. It skips missing and invalid dates.
- **`saveFollowUpDraft_`** Puts the lead's name and interest into a short email and saves it using Gmail's draft method.

If a row says **Check Gmail before retrying**, look for the draft for that recipient. If it exists, update the cell to **Draft made** and add the date. If you confirm no draft was created, clear the status to retry that row. The status is written before the Gmail call to protect against duplicate drafts if a run is interrupted.

## Two-run check

### Live Google Sheets and Gmail test

The Apps Script execution log confirmed both runs against the 25 fictional leads in Google Sheets.

| Run | New Gmail drafts | Emails sent |
| --- | ---: | ---: |
| First | 17 | 0 |
| Second | 0 | 0 |

### Local regression test

Run `node --test test/drafts.test.cjs`. With simulated Sheets and Gmail services and a fixed clock, the first run creates 14 drafts and the second creates zero.

Google references for [Gmail drafts](https://developers.google.com/apps-script/reference/gmail/gmail-app) and [document locks](https://developers.google.com/apps-script/reference/lock/lock-service).
