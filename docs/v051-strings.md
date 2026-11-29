# v0.5.1 Hebrew strings: new, changed and no longer reachable

For educator and finance review. Keys are in `src/i18n/he.json` unless stated. "old" is the 0.5.0 / PR21 text.

## Changed

| Key | New text | Old text |
|---|---|---|
| menu.overwriteTitle | להחליף את המשחק השמור? | למחוק את המשחק השמור? |
| menu.overwriteText | יש לכם משחק באמצע ({details}). התחלת משחק חדש תמחק אותו. אי אפשר לשחזר משחק שנמחק. | יש לכם משחק באמצע ({details}). אם תתחילו משחק חדש, הוא יימחק ואי אפשר יהיה להחזיר אותו. |
| menu.overwriteConfirm | למחוק ולהתחיל משחק חדש | למחוק ולהתחיל חדש |
| menu.overwriteKeep | להשאיר את המשחק השמור | (same) |
| menu.overwriteMode | מצב {mode} | (same) |
| menu.overwriteUnknown | משחק שנשמר בגרסה חדשה יותר | משחק מגרסה חדשה יותר של האפליקציה |
| career.intro.how | מסיימים משחקים של שחקן אחד ומשיגים הישגים, מקבלים נקודות ניסיון ועולים דרגה. גם משחק קצר שנגמר בסיבובים וגם אתגר יומי שהושלם נותנים נקודות ניסיון. | ...עולים דרגה. |
| career.seniority.openText | משחק אחד שמסתיים בשבוע הזה, או אתגר יומי שהושלם, והכול נשמר. | משחק אחד שמסתיים עד סוף יום {day}, והכול נשמר. האתגר היומי עדיין לא נחשב. |
| career.rules.whatCounts | כל משחק רגיל של שחקן אחד שמסתיים נחשב, גם בלי ניצחון, וגם משחק קצר שנגמר בסיבובים. אתגר יומי שהושלם נחשב גם הוא. ויתור על האתגר היומי לא נחשב. | כל משחק רגיל של שחקן אחד שמסתיים נחשב, גם בלי ניצחון. האתגר היומי עדיין לא נחשב, והרצף היומי הוא דבר נפרד מהוותק. |

Note on `career.seniority.openText`: the "{day}" deadline is gone because the pilot has no weekly deadline message.

## New

| Key | Text | Where |
|---|---|---|
| career.homeEntry.label | קריירה | home top bar, before a profile exists |
| career.homeEntry.aria | קריירה: נקודות ניסיון ודרגות | the same button, spoken name |
| career.homeEntry.title | קריירה | title of the intro sheet |
| career.homeEntry.cta | יצירת פרופיל | the intro sheet's primary button |
| career.pick.illustrative | המשכורות והמספרים בדרגות הם מספרים להדגמה במשחק, לא נתוני שכר אמיתיים. | profession picker rank block, career rank list |

The intro sheet reuses existing strings: career.intro.ladder, career.intro.how, career.intro.harder, profile.onDevice.

## Profession rank titles (src/data/professions.he.json)

Simplified so they do not read as an exact professional promotion path.

| Profession | Rank | New | Old |
|---|---|---|---|
| police officer | 1 | שוטר/ת מנוסה | רב-סמל/ת |
| police officer | 2 | ראש/ת צוות | מפקח/ת |
| police officer | 3 | ראש/ת יחידה | מפקד/ת תחנה |
| driver (taxi) | 1 | נהג/ת מנוסה | בעל/ת מונית |
| driver (taxi) | 2 | מנהל/ת צוות נהגים | מנהל/ת תחנה |
| driver (taxi) | 3 | מנהל/ת צי רכבים | בעל/ת צי מוניות |

(The old names are still written in docs/v050 documents, which describe 0.5.0 as it shipped.)

## Glossary (src/data/learn/glossary.he.json, tutorial.he.json kid names)

- roi: term is now "תשואה על הכסף שהשקעתם מהכיס" (was "החזר השקעה"); short text says it is a yearly figure from the cash flow as a percentage of the money put in from the pocket; the family kid name is the same phrase (one name for one number); both game simplifications say it is the single yearly number on the card.
- yield: the simplification says it is the same number as the ROI above (family text does not name the adult term).
- payback: the short text says the calculation uses today's cash flow and the cash flow can change; the family simplification says the money the asset brings in can change and can go down.
- interest, mortgage: the simplification starts with "זה מודל מפושט:".
- dividend: the short text says a company is not required to pay it; the simplification says the same in the real-world sentence.

## No longer reachable (kept in he.json, code kept behind CAREER_FLAGS.demotion = false)

The weekly-deadline warning, return and rank-drop texts: career.seniority.chipWarn, warnProgress, warnRank, warnAfterDrop, and career.rules.keep / week1 / week2 / floor / gameRule. With the flag off the home chip has no "warn" state, the rules sheet shows only "what counts", and nobody is reset or demoted. If the flag is ever turned on, these texts must be re-reviewed first: they are the pressure messages the pilot removed.

## Not changed, noted

- daily.streakBroken is a reassuring line (no loss language): kept.
- career.promoWeek ("until end of day") is an incentive deadline for double XP, not a loss warning: kept. Review if the educator prefers no deadline wording.
- Rank salaries stay as they were; the new illustrative line labels them as game numbers.

## Rules changes behind the text (not strings)

- XP: a short game that ends in rounds pays 10 (flat, no win bonus, no achievements). A completed daily pays 10 (win) or 5 (finished without a win), 0 for giving up, once a day per profile. Both count as an active week.
- Loan: an expense or shortfall loan is offered for exactly what is missing rounded up to 1,000, never above the cash-flow limit used before. A shortfall of 2,500 offers 3,000.
